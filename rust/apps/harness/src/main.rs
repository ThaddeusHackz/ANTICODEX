//! The first ANTICODEX Harness window.
//!
//! This is deliberately not a mock-up. Everything on screen is either real live
//! state or an explicit statement that a feature does not exist yet:
//!
//! * the layout is drawn from the shared theme tokens in `acx-ui`, so changing a
//!   theme changes this window;
//! * Nib is the real rig from `acx-ui`, ticked once per frame, and the eight mood
//!   chips are real controls that change it;
//! * the frame counter, worst frame and overrun count are measurements of this
//!   process, taken from `acx-motion`'s frame guard;
//! * the two cards say what is wired and what is not. There is no fake composer,
//!   no fake transcript and no disabled buttons pretending to be features.
//!
//! The window asks for a frame only while something would change: an idle mascot
//! stops the render loop instead of burning a core.
//!
//! `--smoke` walks the moods, requests frames continuously and quits after
//! [`SMOKE_FRAMES`] frames. CI uses it to prove the platform layer starts, draws
//! and shuts down cleanly on a machine with no user.

use std::time::Instant;

use acx_motion::{FrameDecision, FrameGuard, MotionPreference};
use acx_ui::{BURST_PARTICLES, HARNESS, Mood, Nib, NibPose, Theme};
use gpui::{
    App, Bounds, Context, IntoElement, Render, Window, WindowBounds, WindowOptions, div, prelude::*,
    px, rgb, rgba, size,
};
use gpui_platform::application;

/// Window size at 100% scale.
const WINDOW_WIDTH: f32 = 1180.0;
/// Window height at 100% scale.
const WINDOW_HEIGHT: f32 = 760.0;
/// Sidebar width.
const SIDEBAR_WIDTH: f32 = 248.0;
/// How many frames `--smoke` runs before quitting (about five seconds at 60 fps).
const SMOKE_FRAMES: u64 = 300;
/// How many frames each mood is held for in `--smoke`.
const SMOKE_STEP: u64 = 40;
/// The most burst particles drawn at once; the rig can produce more.
const DRAWN_PARTICLES: usize = 8;

/// What this window is, in the words the user should read first.
const IS_REAL: &[&str] = &[
    "The window itself, opening and closing on macOS, Windows and Linux",
    "Theme tokens with contrast asserted by tests, not by eye",
    "Nib: eight moods, springs, blink, burst, reduced motion",
    "This frame counter, and the frame budget that can stop animation",
];

/// What this window is not, said plainly rather than drawn as a grey button.
const NOT_YET: &[&str] = &[
    "Sessions, projects and a transcript: the agent is not wired to this shell",
    "Tools, approvals, diffs, terminal, plugins, MCP, scheduling",
    "OpenRouter connect: the code is in the CLI, the UI for it is not written",
    "Persistence: nothing this window shows survives a restart, by design",
];

struct Harness {
    nib: Nib,
    theme: Theme,
    guard: FrameGuard,
    last_frame: Instant,
    frames: u64,
    /// Run the mood tour and quit: the CI smoke test.
    smoke: bool,
    /// Whether the OS asked for reduced motion, or the user toggled it here.
    reduced: bool,
}

impl Harness {
    fn new(cx: &mut Context<Self>, smoke: bool) -> Self {
        // The platform's own setting is the first word on reduced motion; the
        // toggle in the window can override it for the session.
        let reduced = cx.reduce_motion();
        Self {
            nib: Nib::new(MotionPreference::from_reduced_flag(reduced)),
            theme: HARNESS,
            guard: FrameGuard::at_least_60fps(),
            last_frame: Instant::now(),
            frames: 0,
            smoke,
            reduced,
        }
    }

    fn set_mood(&mut self, mood: Mood) {
        self.nib.set_mood(mood);
    }

    fn toggle_reduced(&mut self) {
        self.reduced = !self.reduced;
        self.nib
            .set_preference(MotionPreference::from_reduced_flag(self.reduced));
    }
}

impl Render for Harness {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        // One clock for the whole frame: measure it, then spend it.
        let now = Instant::now();
        let elapsed = now.duration_since(self.last_frame);
        self.last_frame = now;
        let decision = self.guard.record(elapsed);
        self.frames = self.frames.saturating_add(1);

        // A late frame costs one skipped animation step, so a slow machine drops
        // motion and keeps the keyboard. Under --smoke we keep asking, because
        // the point there is to prove frames arrive at all.
        let animate = self.smoke || decision == FrameDecision::Animate;
        let pose = if animate {
            self.nib.tick(elapsed.as_secs_f32())
        } else {
            self.nib.pose()
        };

        if self.smoke {
            let step = (self.frames / SMOKE_STEP) as usize % Mood::all().len();
            let mood = Mood::all()[step];
            if mood != self.nib.mood() {
                self.nib.set_mood(mood);
            }
            if self.frames >= SMOKE_FRAMES {
                cx.quit();
            }
            window.request_animation_frame();
        } else if self.nib.wants_frames() && animate {
            window.request_animation_frame();
        }

        let theme = self.theme;
        let mood = self.nib.mood();
        let reduced = self.reduced;
        let stats = format!(
            "frame {} · worst {} ms · overruns {} · {}",
            self.frames,
            self.guard.worst().as_millis(),
            self.guard.overruns(),
            if reduced { "reduced motion" } else { "full motion" },
        );

        div()
            .flex()
            .flex_row()
            .size_full()
            .bg(rgb(theme.canvas.hex()))
            .text_color(rgb(theme.text.hex()))
            .child(sidebar(theme, pose, mood, &stats))
            .child(main_panel(theme, mood, reduced, cx))
    }
}

/// The left column: brand, what this build is, and the mascot.
fn sidebar(theme: Theme, pose: NibPose, mood: Mood, stats: &str) -> impl IntoElement {
    div()
        .flex()
        .flex_col()
        .w(px(SIDEBAR_WIDTH))
        .h_full()
        .p_4()
        .gap_4()
        .bg(rgb(theme.panel.hex()))
        .child(
            div()
                .flex()
                .flex_col()
                .gap_1()
                .child(div().text_lg().child("ANTICODEX"))
                .child(
                    div()
                        .text_sm()
                        .text_color(rgb(theme.muted.hex()))
                        .child("Harness · first window"),
                ),
        )
        .child(div().h(px(1.0)).w_full().bg(rgb(theme.border.hex())))
        .child(section(theme, "In this build", IS_REAL))
        .child(section(theme, "Not in this build", NOT_YET))
        .child(
            div()
                .flex()
                .flex_col()
                .items_center()
                .gap_2()
                .p_3()
                .rounded_md()
                .bg(rgba(0xFFFFFF08))
                .child(nib(theme, pose))
                .child(
                    div()
                        .text_sm()
                        .text_color(rgb(theme.muted.hex()))
                        .child(format!("Nib · {}", mood.label())),
                ),
        )
        .child(div().flex_1())
        .child(
            div()
                .text_sm()
                .text_color(rgb(theme.faint.hex()))
                .child(stats.to_string()),
        )
}

/// A titled list, used for the honest "is" and "is not" columns.
fn section(theme: Theme, title: &'static str, lines: &'static [&'static str]) -> impl IntoElement {
    div()
        .flex()
        .flex_col()
        .gap_1()
        .child(
            div()
                .text_sm()
                .text_color(rgb(theme.faint.hex()))
                .child(title),
        )
        .children(lines.iter().map(|line| {
            div()
                .p_2()
                .rounded_md()
                .text_sm()
                .text_color(rgb(theme.muted.hex()))
                .child(line.to_string())
        }))
}

/// Nib, drawn from the rig's numbers. No art assets: every part is a rectangle
/// the pose can size, which is why the poses are testable without a GPU.
fn nib(theme: Theme, pose: NibPose) -> impl IntoElement {
    let scale = pose.scale.clamp(0.5, 1.5);
    let lift = pose.lift.max(0.0);
    let eye_height = (10.0 * pose.eyes_open).max(1.5);
    let mouth_width = 14.0 + 10.0 * pose.mouth.max(0.0);
    let ink = rgb(theme.mascot_ink.hex());

    let eye = || {
        div()
            .w(px(6.0))
            .h(px(eye_height))
            .rounded_md()
            .bg(ink)
    };

    // The burst: dots that appear with the celebration and vanish with it. The
    // rig owns the count; the view only cools it down to a drawable number.
    let alpha = ((pose.particles as f32 / BURST_PARTICLES).clamp(0.0, 1.0) * 255.0) as u32;
    let dot = rgba((theme.accent.hex() << 8) | alpha);

    div()
        .flex()
        .flex_col()
        .items_center()
        .gap_1()
        .child(div().h(px(lift)))
        .child(
            div()
                .flex()
                .gap_1()
                .h(px(10.0))
                .children((0..DRAWN_PARTICLES).map(move |_| {
                    div().w(px(2.0)).h(px(6.0)).rounded_md().bg(dot)
                })),
        )
        .child(
            div()
                .flex()
                .flex_col()
                .items_center()
                .justify_center()
                .gap_2()
                .w(px(74.0 * scale))
                .h(px(64.0 * scale))
                .rounded_md()
                .bg(rgb(theme.mascot.hex()))
                .child(div().flex().gap_2().child(eye()).child(eye()))
                .child(
                    div()
                        .w(px(mouth_width))
                        .h(px(2.0))
                        .rounded_md()
                        .bg(ink),
                ),
        )
}

/// The right column: a header, the two honest cards and the mood controls.
fn main_panel(
    theme: Theme,
    mood: Mood,
    reduced: bool,
    cx: &mut Context<Harness>,
) -> impl IntoElement {
    let pill_background = if reduced {
        rgba(0xFFFFFF1A)
    } else {
        rgba(0xFFFFFF08)
    };

    div()
        .flex()
        .flex_col()
        .flex_1()
        .h_full()
        .gap_4()
        .p_6()
        .child(
            div()
                .flex()
                .flex_row()
                .items_center()
                .justify_between()
                .child(
                    div()
                        .flex()
                        .flex_col()
                        .gap_1()
                        .child(div().text_xl().child("First window"))
                        .child(
                            div()
                                .text_sm()
                                .text_color(rgb(theme.muted.hex()))
                                .child("Everything here is measured, or it says it is missing."),
                        ),
                )
                .child(
                    div()
                        // GPUI needs an id before an element can take a handler.
                        .id("reduced-motion")
                        // A real control: it changes the rig's policy, now.
                        .cursor_pointer()
                        .p_2()
                        .rounded_md()
                        .bg(pill_background)
                        .text_sm()
                        .text_color(rgb(theme.text.hex()))
                        .child(if reduced {
                            "Reduced motion: on"
                        } else {
                            "Reduced motion: off"
                        })
                        .on_click(cx.listener(|this, _, _window, cx| {
                            this.toggle_reduced();
                            cx.notify();
                        })),
                ),
        )
        .child(
            div()
                .flex()
                .flex_col()
                .gap_2()
                .child(
                    div()
                        .text_sm()
                        .text_color(rgb(theme.faint.hex()))
                        .child("Nib's mood - click one"),
                )
                .child(
                    div()
                        .flex()
                        .flex_row()
                        .gap_2()
                        .children(Mood::all().into_iter().map(move |each| {
                            let active = each == mood;
                            let background = if active {
                                rgba(0xFFFFFF1A)
                            } else {
                                rgba(0xFFFFFF08)
                            };
                            let colour = if active { theme.text } else { theme.muted };
                            div()
                                .id(each.id())
                                .cursor_pointer()
                                .p_2()
                                .rounded_md()
                                .bg(background)
                                .text_sm()
                                .text_color(rgb(colour.hex()))
                                .child(each.label())
                                .on_click(cx.listener(move |this, _, _window, cx| {
                                    this.set_mood(each);
                                    cx.notify();
                                }))
                        })),
                ),
        )
        .child(div().h(px(1.0)).w_full().bg(rgb(theme.border.hex())))
        .child(
            div()
                .flex()
                .flex_col()
                .gap_1()
                .child(
                    div()
                        .text_xl()
                        .text_color(rgb(theme.text.hex()))
                        .child("The shell, not the agent"),
                )
                .child(
                    div()
                        .text_sm()
                        .text_color(rgb(theme.muted.hex()))
                        .child(
                            "A window that cannot yet act is a shell. Rather than draw a fake \
                             transcript and grey out buttons, this one shows its own state and \
                             says what is unfinished.",
                        ),
                ),
        )
}

fn main() {
    let smoke = std::env::args().any(|argument| argument == "--smoke");
    application().run(move |cx: &mut App| {
        let bounds = Bounds::centered(None, size(px(WINDOW_WIDTH), px(WINDOW_HEIGHT)), cx);
        cx.open_window(
            WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(bounds)),
                ..Default::default()
            },
            move |_window, cx| cx.new(|cx| Harness::new(cx, smoke)),
        )
        .detach_and_log_err(cx);
        cx.activate(true);
    });
}
