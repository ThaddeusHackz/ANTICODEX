#![forbid(unsafe_code)]

//! The agent core: what a turn is, what a tool call needs before it runs, and how
//! to take it back afterwards.
//!
//! This crate is deliberately blind. It has no network, no filesystem and no
//! window, so every rule the product depends on can be tested exactly:
//!
//! * **Streaming is assembled, not displayed greedily.** [`TurnBuffer`] folds the
//!   provider's [`StreamEvent`]s into a [`Message`], including tool-call arguments
//!   that arrive in fragments. What the UI shows is what the buffer holds.
//! * **Nothing risky runs on trust.** [`Policy::decide`] is the only opinion about
//!   whether a tool may run, and an unknown tool is refused rather than guessed.
//!   [`Approvals`] is the queue a human answers.
//! * **Every change is reversible.** [`Journal`] records what a write or delete
//!   did to a file, so the window can offer undo and rewind to a mark instead of
//!   apologising afterwards.

use acx_providers::StreamEvent;

// ---------------------------------------------------------------------------
// Turns
// ---------------------------------------------------------------------------

/// Who produced a message.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Role {
    /// Instructions that frame the turn.
    System,
    /// What the person typed.
    User,
    /// What the model said, including any tool calls it asked for.
    Assistant,
    /// The output of a tool the assistant called.
    Tool,
}

/// One piece of a message.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Block {
    /// Visible text.
    Text(String),
    /// Reasoning the provider chose to expose.
    Reasoning(String),
    /// A tool the model asked to run.
    ToolCall(ToolCall),
    /// What that tool returned.
    ToolResult(ToolResult),
}

/// A request from the model to run one tool.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ToolCall {
    /// Provider-assigned id, or a local one when the provider sent none.
    pub id: String,
    /// Tool name.
    pub name: String,
    /// JSON arguments. Kept as text: the tool decides whether it parses.
    pub arguments: String,
}

/// What a tool returned.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ToolResult {
    /// The id of the [`ToolCall`] this answers.
    pub id: String,
    /// Tool name, repeated so a transcript is readable without the call beside it.
    pub name: String,
    /// Output, or an error message.
    pub content: String,
    /// Whether the tool failed.
    pub is_error: bool,
}

/// A complete message: a role and its blocks, in order.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Message {
    /// Who said it.
    pub role: Role,
    /// What was said, in the order it was said.
    pub blocks: Vec<Block>,
}

impl Message {
    /// A user message of plain text.
    #[must_use]
    pub fn user(text: impl Into<String>) -> Self {
        Self {
            role: Role::User,
            blocks: vec![Block::Text(text.into())],
        }
    }

    /// An assistant message from blocks.
    #[must_use]
    pub fn assistant(blocks: Vec<Block>) -> Self {
        Self {
            role: Role::Assistant,
            blocks,
        }
    }

    /// All visible text joined, ignoring reasoning and tool traffic.
    #[must_use]
    pub fn text(&self) -> String {
        let mut out = String::new();
        for block in &self.blocks {
            if let Block::Text(text) = block {
                out.push_str(text);
            }
        }
        out
    }

    /// Every tool call in the message.
    #[must_use]
    pub fn tool_calls(&self) -> Vec<&ToolCall> {
        self.blocks
            .iter()
            .filter_map(|block| match block {
                Block::ToolCall(call) => Some(call),
                _ => None,
            })
            .collect()
    }
}

/// Token accounting for a turn, as the provider reported it.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Usage {
    /// Prompt tokens.
    pub input_tokens: u64,
    /// Completion tokens.
    pub output_tokens: u64,
}

impl Usage {
    /// The total, which is what a cost meter multiplies.
    #[must_use]
    pub const fn total(self) -> u64 {
        self.input_tokens + self.output_tokens
    }
}

/// Assembles a stream into one assistant message.
///
/// Tool-call arguments arrive in fragments. A fragment carrying an id we have not
/// seen opens a new call; a fragment without one continues the previous call, which
/// is how every provider in the workspace actually behaves.
#[derive(Clone, Debug, Default)]
pub struct TurnBuffer {
    text: String,
    reasoning: String,
    calls: Vec<ToolCall>,
    /// Index of the call still accepting fragments.
    open_call: Option<usize>,
    usage: Usage,
    finished: bool,
    error: Option<String>,
}

impl TurnBuffer {
    /// An empty buffer.
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// Fold one stream event in.
    pub fn apply(&mut self, event: &StreamEvent) {
        // After an error or a normal end, later events are noise from a provider
        // that did not close the connection politely. Ignore them rather than
        // silently corrupting a finished turn.
        if self.finished || self.error.is_some() {
            return;
        }
        match event {
            StreamEvent::Text(delta) => self.text.push_str(delta),
            StreamEvent::Reasoning(delta) => self.reasoning.push_str(delta),
            StreamEvent::ToolCall {
                id,
                name,
                arguments,
            } => self.apply_call(id.as_deref(), name, arguments),
            StreamEvent::Usage {
                input_tokens,
                output_tokens,
            } => {
                self.usage.input_tokens = self.usage.input_tokens.saturating_add(*input_tokens);
                self.usage.output_tokens = self.usage.output_tokens.saturating_add(*output_tokens);
            }
            StreamEvent::Done => {
                self.finished = true;
                self.open_call = None;
            }
            StreamEvent::Error(message) => {
                self.error = Some(message.clone());
                self.open_call = None;
            }
        }
    }

    fn apply_call(&mut self, id: Option<&str>, name: &str, arguments: &str) {
        // Continue the open call when the provider sent no id, or the same id.
        if let Some(index) = self.open_call {
            let open = &self.calls[index];
            let same_id = id.is_none() || Some(open.id.as_str()) == id;
            if same_id && open.name == name {
                self.calls[index].arguments.push_str(arguments);
                return;
            }
        }
        let call_id = match id {
            Some(id) => id.to_string(),
            // A local id keeps every call addressable even when a provider omits
            // one; predicates never rely on the format.
            None => format!("local-{}-{}", self.calls.len(), name),
        };
        self.calls.push(ToolCall {
            id: call_id,
            name: name.to_string(),
            arguments: arguments.to_string(),
        });
        self.open_call = Some(self.calls.len() - 1);
    }

    /// Visible text so far, for a streaming cursor.
    #[must_use]
    pub fn text(&self) -> &str {
        &self.text
    }

    /// Reasoning so far.
    #[must_use]
    pub fn reasoning(&self) -> &str {
        &self.reasoning
    }

    /// Usage so far.
    #[must_use]
    pub const fn usage(&self) -> Usage {
        self.usage
    }

    /// Whether the provider said the turn ended.
    #[must_use]
    pub const fn is_finished(&self) -> bool {
        self.finished
    }

    /// The error that ended the turn, if any.
    #[must_use]
    pub fn error(&self) -> Option<&str> {
        self.error.as_deref()
    }

    /// Whether this turn asked for any tool at all.
    #[must_use]
    pub fn needs_tools(&self) -> bool {
        !self.calls.is_empty()
    }

    /// Finish the turn into a message. Blocks are ordered as a reader expects:
    /// reasoning, then text, then the calls it made.
    #[must_use]
    pub fn into_message(self) -> Message {
        let mut blocks = Vec::new();
        if !self.reasoning.is_empty() {
            blocks.push(Block::Reasoning(self.reasoning));
        }
        if !self.text.is_empty() {
            blocks.push(Block::Text(self.text));
        }
        blocks.extend(self.calls.into_iter().map(Block::ToolCall));
        Message::assistant(blocks)
    }
}

// ---------------------------------------------------------------------------
// Tools and the approval gate
// ---------------------------------------------------------------------------

/// How much damage a tool can do, ordered from harmless to alarming.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Risk {
    /// Reads and looks things up.
    ReadOnly,
    /// Writes files in the workspace.
    WritesFiles,
    /// Runs commands in a shell.
    RunsCommands,
    /// Talks to something outside this machine.
    Network,
}

impl Risk {
    /// The word a prompt shows.
    #[must_use]
    pub const fn label(self) -> &'static str {
        match self {
            Risk::ReadOnly => "reads",
            Risk::WritesFiles => "writes files",
            Risk::RunsCommands => "runs commands",
            Risk::Network => "uses the network",
        }
    }
}

/// What a tool needs to be allowed to run.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ToolSpec {
    /// Tool name as the model sees it.
    pub name: &'static str,
    /// What it can do to the machine.
    pub risk: Risk,
}

/// The tools this build knows about. A tool that is not here cannot run, because
/// the gate refuses anything it has no spec for.
#[derive(Clone, Debug)]
pub struct Toolbox {
    specs: Vec<ToolSpec>,
}

impl Toolbox {
    /// The core set the Harness ships with.
    #[must_use]
    pub fn standard() -> Self {
        Self {
            specs: vec![
                ToolSpec {
                    name: "read_file",
                    risk: Risk::ReadOnly,
                },
                ToolSpec {
                    name: "list_dir",
                    risk: Risk::ReadOnly,
                },
                ToolSpec {
                    name: "write_file",
                    risk: Risk::WritesFiles,
                },
                ToolSpec {
                    name: "apply_patch",
                    risk: Risk::WritesFiles,
                },
                ToolSpec {
                    name: "run_command",
                    risk: Risk::RunsCommands,
                },
                ToolSpec {
                    name: "web_fetch",
                    risk: Risk::Network,
                },
            ],
        }
    }

    /// Look a tool up.
    #[must_use]
    pub fn spec(&self, name: &str) -> Option<&ToolSpec> {
        self.specs.iter().find(|spec| spec.name == name)
    }

    /// Every tool, for a settings screen.
    #[must_use]
    pub fn specs(&self) -> &[ToolSpec] {
        &self.specs
    }
}

/// What happens when a tool is requested.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Decision {
    /// Run it.
    Run,
    /// Ask the person first.
    AskUser,
    /// Do not run it, and say why in one line.
    Refuse(&'static str),
}

/// The standing rule about risky actions.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Policy {
    /// Run everything the toolbox knows.
    Auto,
    /// Ask before anything at or above this risk.
    AskAbove(Risk),
    /// Refuse anything at or above this risk.
    DenyAbove(Risk),
}

impl Policy {
    /// Decide one tool call. Unknown tools are refused, never assumed harmless.
    #[must_use]
    pub fn decide(self, toolbox: &Toolbox, name: &str) -> Decision {
        let Some(spec) = toolbox.spec(name) else {
            return Decision::Refuse("unknown tool");
        };
        match self {
            Policy::Auto => Decision::Run,
            Policy::AskAbove(threshold) => {
                if spec.risk >= threshold {
                    Decision::AskUser
                } else {
                    Decision::Run
                }
            }
            Policy::DenyAbove(threshold) => {
                if spec.risk >= threshold {
                    Decision::Refuse("blocked by policy")
                } else {
                    Decision::Run
                }
            }
        }
    }

    /// The default: writes and worse need a human.
    #[must_use]
    pub const fn cautious() -> Self {
        Policy::AskAbove(Risk::WritesFiles)
    }
}

/// One question waiting for a human.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ApprovalRequest {
    /// Stable id, echoed by the answer.
    pub id: u64,
    /// Tool that wants to run.
    pub tool: String,
    /// What it can do.
    pub risk: Risk,
    /// One line describing this specific call.
    pub summary: String,
}

/// What the person said.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Answer {
    /// Run it.
    Approved,
    /// Do not run it.
    Denied,
}

/// The queue of questions a human has been asked but has not answered.
#[derive(Clone, Debug, Default)]
pub struct Approvals {
    next_id: u64,
    pending: Vec<ApprovalRequest>,
    answered: Vec<(ApprovalRequest, Answer)>,
}

impl Approvals {
    /// An empty queue.
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// Ask about a call. Returns the id the answer must quote.
    pub fn ask(&mut self, tool: impl Into<String>, risk: Risk, summary: impl Into<String>) -> u64 {
        self.next_id = self.next_id.saturating_add(1);
        let id = self.next_id;
        self.pending.push(ApprovalRequest {
            id,
            tool: tool.into(),
            risk,
            summary: summary.into(),
        });
        id
    }

    /// The questions still open, oldest first.
    #[must_use]
    pub fn pending(&self) -> &[ApprovalRequest] {
        &self.pending
    }

    /// Answer a question. `None` means it was already answered or never existed,
    /// which is what a double click produces.
    pub fn answer(&mut self, id: u64, answer: Answer) -> Option<ApprovalRequest> {
        let index = self.pending.iter().position(|request| request.id == id)?;
        let request = self.pending.remove(index);
        self.answered.push((request.clone(), answer));
        Some(request)
    }

    /// Everything answered, in the order it was answered.
    #[must_use]
    pub fn answered(&self) -> &[(ApprovalRequest, Answer)] {
        &self.answered
    }

    /// How many answers were approvals, for a session summary.
    #[must_use]
    pub fn approved_count(&self) -> usize {
        self.answered
            .iter()
            .filter(|(_, answer)| *answer == Answer::Approved)
            .count()
    }
}

// ---------------------------------------------------------------------------
// Undo and rewind
// ---------------------------------------------------------------------------

/// One file change the agent made.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Entry {
    /// A file was written, possibly over something.
    Wrote {
        /// Path as the tool saw it.
        path: String,
        /// What was there before, or `None` if the file was created.
        before: Option<String>,
        /// What is there now.
        after: String,
    },
    /// A file was deleted.
    Deleted {
        /// Path as the tool saw it.
        path: String,
        /// Its contents, kept so the delete can be undone.
        before: String,
    },
}

/// What to do to the filesystem to undo something.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Restore {
    /// Path to write or remove.
    pub path: String,
    /// Content to write back, or `None` to remove the file.
    pub content: Option<String>,
}

/// An undo stack for everything the agent did to files.
#[derive(Clone, Debug, Default)]
pub struct Journal {
    entries: Vec<Entry>,
}

impl Journal {
    /// An empty journal.
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// Record a write. `before` is what the file held, if it existed.
    pub fn record_write(
        &mut self,
        path: impl Into<String>,
        before: Option<String>,
        after: impl Into<String>,
    ) {
        self.entries.push(Entry::Wrote {
            path: path.into(),
            before,
            after: after.into(),
        });
    }

    /// Record a delete, keeping the content so it can be restored.
    pub fn record_delete(&mut self, path: impl Into<String>, before: impl Into<String>) {
        self.entries.push(Entry::Deleted {
            path: path.into(),
            before: before.into(),
        });
    }

    /// How many changes are recorded.
    #[must_use]
    pub fn len(&self) -> usize {
        self.entries.len()
    }

    /// Whether nothing has been changed.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    /// The entries, oldest first.
    #[must_use]
    pub fn entries(&self) -> &[Entry] {
        &self.entries
    }

    /// A mark a rewind can return to: the current length.
    #[must_use]
    pub fn mark(&self) -> usize {
        self.entries.len()
    }

    /// Undo the last change. `None` when there is nothing to undo.
    pub fn undo_last(&mut self) -> Option<Restore> {
        let entry = self.entries.pop()?;
        Some(match entry {
            Entry::Wrote { path, before, .. } => Restore {
                path,
                content: before,
            },
            Entry::Deleted { path, before } => Restore {
                path,
                content: Some(before),
            },
        })
    }

    /// Undo everything recorded after `mark`, newest first.
    ///
    /// A mark ahead of the journal is treated as the current position, so a stale
    /// mark rewinds nothing instead of panicking.
    pub fn rewind_to(&mut self, mark: usize) -> Vec<Restore> {
        let mut restores = Vec::new();
        while self.entries.len() > mark {
            match self.undo_last() {
                Some(restore) => restores.push(restore),
                None => break,
            }
        }
        restores
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    fn call_fragment(id: Option<&str>, name: &str, arguments: &str) -> StreamEvent {
        StreamEvent::ToolCall {
            id: id.map(ToString::to_string),
            name: name.to_string(),
            arguments: arguments.to_string(),
        }
    }

    #[test]
    fn text_deltas_assemble_into_one_message() {
        let mut buffer = TurnBuffer::new();
        for delta in ["Hel", "lo, ", "world"] {
            buffer.apply(&StreamEvent::Text(delta.to_string()));
        }
        assert_eq!(buffer.text(), "Hello, world");
        let message = buffer.into_message();
        assert_eq!(message.role, Role::Assistant);
        assert_eq!(message.text(), "Hello, world");
    }

    #[test]
    fn reasoning_is_kept_apart_from_the_answer() {
        let mut buffer = TurnBuffer::new();
        buffer.apply(&StreamEvent::Reasoning("thinking".to_string()));
        buffer.apply(&StreamEvent::Text("answer".to_string()));
        let message = buffer.into_message();
        assert_eq!(message.text(), "answer");
        assert!(matches!(message.blocks[0], Block::Reasoning(_)));
    }

    #[test]
    fn tool_arguments_assembled_from_fragments_stay_in_one_call() {
        let mut buffer = TurnBuffer::new();
        buffer.apply(&call_fragment(Some("call-1"), "read_file", "{\"path\":"));
        buffer.apply(&call_fragment(None, "read_file", "\"src/main.rs\""));
        buffer.apply(&call_fragment(None, "read_file", "}"));
        let message = buffer.into_message();
        let calls = message.tool_calls();
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0].arguments, "{\"path\":\"src/main.rs\"}");
        assert_eq!(calls[0].id, "call-1");
    }

    #[test]
    fn a_second_tool_call_with_a_new_id_gets_its_own_entry() {
        let mut buffer = TurnBuffer::new();
        buffer.apply(&call_fragment(Some("a"), "read_file", "{}"));
        buffer.apply(&call_fragment(Some("b"), "run_command", "{}"));
        let message = buffer.into_message();
        let calls = message.tool_calls();
        assert_eq!(calls.len(), 2);
        assert_eq!(calls[1].name, "run_command");
        assert_eq!(calls[1].id, "b");
    }

    #[test]
    fn a_provider_that_sends_no_id_still_yields_addressable_calls() {
        let mut buffer = TurnBuffer::new();
        buffer.apply(&call_fragment(None, "list_dir", "{}"));
        let message = buffer.into_message();
        assert!(message.tool_calls()[0].id.starts_with("local-"));
    }

    #[test]
    fn usage_accumulates_and_survives_the_turn() {
        let mut buffer = TurnBuffer::new();
        buffer.apply(&StreamEvent::Usage {
            input_tokens: 10,
            output_tokens: 4,
        });
        buffer.apply(&StreamEvent::Usage {
            input_tokens: 1,
            output_tokens: 2,
        });
        assert_eq!(
            buffer.usage(),
            Usage {
                input_tokens: 11,
                output_tokens: 6,
            }
        );
        assert_eq!(buffer.usage().total(), 17);
    }

    #[test]
    fn a_finished_turn_ignores_late_events() {
        let mut buffer = TurnBuffer::new();
        buffer.apply(&StreamEvent::Text("done".to_string()));
        buffer.apply(&StreamEvent::Done);
        buffer.apply(&StreamEvent::Text(" and more".to_string()));
        assert!(buffer.is_finished());
        assert_eq!(buffer.text(), "done");
    }

    #[test]
    fn an_error_ends_the_turn_and_is_readable() {
        let mut buffer = TurnBuffer::new();
        buffer.apply(&StreamEvent::Text("partial".to_string()));
        buffer.apply(&StreamEvent::Error("rate limited".to_string()));
        buffer.apply(&StreamEvent::Text(" ignored".to_string()));
        assert_eq!(buffer.error(), Some("rate limited"));
        assert_eq!(buffer.text(), "partial");
        assert!(!buffer.is_finished(), "an error is not a normal finish");
    }

    #[test]
    fn a_turn_that_asked_for_tools_says_so() {
        let mut buffer = TurnBuffer::new();
        assert!(!buffer.needs_tools());
        buffer.apply(&call_fragment(Some("x"), "read_file", "{}"));
        assert!(buffer.needs_tools());
    }

    #[test]
    fn an_unknown_tool_is_refused_rather_than_assumed_safe() {
        let toolbox = Toolbox::standard();
        for policy in [
            Policy::Auto,
            Policy::cautious(),
            Policy::DenyAbove(Risk::Network),
        ] {
            assert_eq!(
                policy.decide(&toolbox, "rm_rf_everything"),
                Decision::Refuse("unknown tool")
            );
        }
    }

    #[test]
    fn the_cautious_policy_runs_reads_and_asks_about_the_rest() {
        let toolbox = Toolbox::standard();
        let policy = Policy::cautious();
        assert_eq!(policy.decide(&toolbox, "read_file"), Decision::Run);
        assert_eq!(policy.decide(&toolbox, "list_dir"), Decision::Run);
        assert_eq!(policy.decide(&toolbox, "write_file"), Decision::AskUser);
        assert_eq!(policy.decide(&toolbox, "run_command"), Decision::AskUser);
        assert_eq!(policy.decide(&toolbox, "web_fetch"), Decision::AskUser);
    }

    #[test]
    fn a_deny_policy_blocks_without_asking() {
        let toolbox = Toolbox::standard();
        let policy = Policy::DenyAbove(Risk::RunsCommands);
        assert_eq!(policy.decide(&toolbox, "write_file"), Decision::Run);
        assert_eq!(
            policy.decide(&toolbox, "run_command"),
            Decision::Refuse("blocked by policy")
        );
        assert_eq!(
            policy.decide(&toolbox, "web_fetch"),
            Decision::Refuse("blocked by policy")
        );
    }

    #[test]
    fn risk_is_ordered_from_harmless_to_alarming() {
        assert!(Risk::ReadOnly < Risk::WritesFiles);
        assert!(Risk::WritesFiles < Risk::RunsCommands);
        assert!(Risk::RunsCommands < Risk::Network);
    }

    #[test]
    fn every_tool_spec_has_a_label_for_its_risk() {
        let toolbox = Toolbox::standard();
        assert!(!toolbox.specs().is_empty());
        for spec in toolbox.specs() {
            assert!(!spec.risk.label().is_empty());
            assert_eq!(toolbox.spec(spec.name), Some(spec));
        }
    }

    #[test]
    fn approvals_are_queued_answered_and_never_answered_twice() {
        let mut approvals = Approvals::new();
        let first = approvals.ask("write_file", Risk::WritesFiles, "overwrite README.md");
        let second = approvals.ask("run_command", Risk::RunsCommands, "cargo test");
        assert!(second > first, "ids must increase");
        assert_eq!(approvals.pending().len(), 2);

        assert!(approvals.answer(first, Answer::Approved).is_some());
        assert_eq!(approvals.pending().len(), 1);
        assert!(
            approvals.answer(first, Answer::Denied).is_none(),
            "double answer"
        );
        assert_eq!(approvals.approved_count(), 1);
        assert_eq!(approvals.answered().len(), 1);
        assert_eq!(approvals.pending()[0].summary, "cargo test");
    }

    #[test]
    fn answering_something_that_was_never_asked_is_none() {
        let mut approvals = Approvals::new();
        assert!(approvals.answer(99, Answer::Approved).is_none());
        assert!(approvals.pending().is_empty());
    }

    #[test]
    fn undoing_a_write_puts_the_previous_content_back() {
        let mut journal = Journal::new();
        journal.record_write("a.txt", Some("old".to_string()), "new");
        let restore = journal.undo_last().expect("something to undo");
        assert_eq!(restore.path, "a.txt");
        assert_eq!(restore.content.as_deref(), Some("old"));
        assert!(journal.is_empty());
    }

    #[test]
    fn undoing_a_created_file_removes_it() {
        let mut journal = Journal::new();
        journal.record_write("new.txt", None, "contents");
        let restore = journal.undo_last().expect("something to undo");
        assert_eq!(
            restore.content, None,
            "a created file is removed, not emptied"
        );
    }

    #[test]
    fn undoing_a_delete_restores_the_content() {
        let mut journal = Journal::new();
        journal.record_delete("gone.txt", "kept safely");
        let restore = journal.undo_last().expect("something to undo");
        assert_eq!(restore.content.as_deref(), Some("kept safely"));
    }

    #[test]
    fn undo_on_an_empty_journal_is_none_not_a_panic() {
        let mut journal = Journal::new();
        assert!(journal.undo_last().is_none());
        assert!(journal.rewind_to(0).is_empty());
    }

    #[test]
    fn rewinding_to_a_mark_undoes_newest_first() {
        let mut journal = Journal::new();
        journal.record_write("one.txt", None, "1");
        let mark = journal.mark();
        journal.record_write("two.txt", None, "2");
        journal.record_delete("three.txt", "3");
        assert_eq!(journal.len(), 3);

        let restores = journal.rewind_to(mark);
        assert_eq!(restores.len(), 2);
        assert_eq!(restores[0].path, "three.txt", "newest first");
        assert_eq!(restores[1].path, "two.txt");
        assert_eq!(journal.len(), 1);
        assert_eq!(journal.mark(), mark);
    }

    #[test]
    fn a_stale_mark_rewinds_nothing() {
        let mut journal = Journal::new();
        journal.record_write("one.txt", None, "1");
        assert!(journal.rewind_to(50).is_empty());
        assert_eq!(journal.len(), 1);
    }
}
