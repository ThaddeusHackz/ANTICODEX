#![forbid(unsafe_code)]

//! Everything visually shared between the four apps, with no renderer attached.
//!
//! This crate is deliberately GPU-free: it holds the theme tokens, the mascot's
//! rig and the springs that drive panels, and it turns them into plain numbers
//! and colours. A GPUI view reads a [`NibPose`] and draws it; a test reads the
//! same pose and asserts on it. That split is what lets the look and feel of the
//! apps be tested on three operating systems in CI, where there is no display.
//!
//! Three rules live here rather than in the views:
//!
//! 1. **Reduced motion is a policy, not a wish.** When the platform asks for it,
//!    every spring in this crate snaps and every particle stops. There is no code
//!    path where a view can animate anyway.
//! 2. **Animation never owns the input.** Moods and split ratios are set
//!    instantly; only what you see lags. [`Nib::set_mood`] and [`Split::set`]
//!    take effect on the next tick without any queued transition.
//! 3. **Colour is never the only signal.** Status colours are paired with an icon
//!    and a word everywhere they are used, and the contrast ratios they must
//!    clear are asserted by tests below.

use acx_motion::{MotionPreference, Spring, SpringValue};

// ---------------------------------------------------------------------------
// Colour
// ---------------------------------------------------------------------------

/// An 8-bit sRGB colour. The renderers take these; nothing here is platform
/// specific, which is why it is ours rather than a re-export.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Rgb {
    /// Red channel.
    pub r: u8,
    /// Green channel.
    pub g: u8,
    /// Blue channel.
    pub b: u8,
}

impl Rgb {
    /// Build a colour from channels.
    #[must_use]
    pub const fn new(r: u8, g: u8, b: u8) -> Self {
        Self { r, g, b }
    }

    /// The colour as `0xRRGGBB`, which is what GPUI's `rgb()` and every other
    /// toolkit's packed integer want.
    #[must_use]
    pub const fn hex(self) -> u32 {
        ((self.r as u32) << 16) | ((self.g as u32) << 8) | (self.b as u32)
    }

    /// The colour as `#rrggbb`, for CSS, SVG and export.
    #[must_use]
    pub fn css(self) -> String {
        format!("#{:02x}{:02x}{:02x}", self.r, self.g, self.b)
    }

    /// Linear blend toward `other`. `t` is clamped to `0.0..=1.0`.
    #[must_use]
    pub fn mix(self, other: Self, t: f32) -> Self {
        let t = t.clamp(0.0, 1.0);
        let lerp = |a: u8, b: u8| -> u8 {
            let (a, b) = (f32::from(a), f32::from(b));
            (a + (b - a) * t).round().clamp(0.0, 255.0) as u8
        };
        Self::new(
            lerp(self.r, other.r),
            lerp(self.g, other.g),
            lerp(self.b, other.b),
        )
    }

    /// WCAG 2.x relative luminance.
    #[must_use]
    pub fn relative_luminance(self) -> f32 {
        fn channel(value: u8) -> f32 {
            let c = f32::from(value) / 255.0;
            if c <= 0.039_28 {
                c / 12.92
            } else {
                ((c + 0.055) / 1.055).powf(2.4)
            }
        }
        0.2126 * channel(self.r) + 0.7152 * channel(self.g) + 0.0722 * channel(self.b)
    }
}

/// WCAG contrast ratio between two colours, from 1.0 (identical) to 21.0
/// (black on white).
#[must_use]
pub fn contrast_ratio(a: Rgb, b: Rgb) -> f32 {
    let (la, lb) = (a.relative_luminance(), b.relative_luminance());
    let (hi, lo) = if la >= lb { (la, lb) } else { (lb, la) };
    (hi + 0.05) / (lo + 0.05)
}

// ---------------------------------------------------------------------------
// Theme
// ---------------------------------------------------------------------------

/// Which theme a window is wearing.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ThemeId {
    /// Near-zero chrome, greyscale: the Harness look.
    Harness,
    /// The same layout in cooler, darker ink.
    Night,
    /// High contrast, for people who need it.
    Contrast,
}

/// A complete set of colour tokens. Views ask for roles, never for hex values.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Theme {
    /// Which theme this is.
    pub id: ThemeId,
    /// The window background, behind everything.
    pub canvas: Rgb,
    /// Panels and sidebars.
    pub panel: Rgb,
    /// Cards and popovers raised above a panel.
    pub raised: Rgb,
    /// Hairline borders and dividers.
    pub border: Rgb,
    /// Primary text.
    pub text: Rgb,
    /// Secondary text: labels, timestamps.
    pub muted: Rgb,
    /// Tertiary text: hints, disabled, counts.
    pub faint: Rgb,
    /// The one accent. Selection, focus, the agent cursor.
    pub accent: Rgb,
    /// Focus ring, which must be visible on every surface.
    pub focus: Rgb,
    /// Success: a tool finished, a test passed.
    pub success: Rgb,
    /// Warning: a cost limit approaching, an approval pending.
    pub warning: Rgb,
    /// Danger: an error, a destructive approval.
    pub danger: Rgb,
    /// Nib's body.
    pub mascot: Rgb,
    /// Nib's face ink.
    pub mascot_ink: Rgb,
}

/// Greyscale by default: no brand colour inside the workspace.
pub const HARNESS: Theme = Theme {
    id: ThemeId::Harness,
    canvas: Rgb::new(0x0B, 0x0B, 0x0C),
    panel: Rgb::new(0x12, 0x12, 0x14),
    raised: Rgb::new(0x1A, 0x1A, 0x1D),
    border: Rgb::new(0x27, 0x27, 0x2B),
    text: Rgb::new(0xED, 0xED, 0xEF),
    muted: Rgb::new(0xA0, 0xA0, 0xA6),
    faint: Rgb::new(0x6E, 0x6E, 0x75),
    accent: Rgb::new(0xED, 0xED, 0xEF),
    focus: Rgb::new(0x8A, 0x8A, 0x92),
    success: Rgb::new(0x7F, 0xB0, 0x8C),
    warning: Rgb::new(0xD2, 0xA7, 0x5E),
    danger: Rgb::new(0xD9, 0x7A, 0x7A),
    mascot: Rgb::new(0xE8, 0xE4, 0xDC),
    mascot_ink: Rgb::new(0x1B, 0x1B, 0x1E),
};

/// The same structure with cooler ink and a visible blue accent.
pub const NIGHT: Theme = Theme {
    id: ThemeId::Night,
    canvas: Rgb::new(0x07, 0x08, 0x0A),
    panel: Rgb::new(0x0D, 0x10, 0x14),
    raised: Rgb::new(0x14, 0x18, 0x1E),
    border: Rgb::new(0x22, 0x28, 0x31),
    text: Rgb::new(0xE6, 0xEA, 0xF0),
    muted: Rgb::new(0x9A, 0xA3, 0xAE),
    faint: Rgb::new(0x6B, 0x74, 0x80),
    accent: Rgb::new(0x79, 0xB8, 0xFF),
    focus: Rgb::new(0x79, 0xB8, 0xFF),
    success: Rgb::new(0x6F, 0xB2, 0x8B),
    warning: Rgb::new(0xD6, 0xA5, 0x5B),
    danger: Rgb::new(0xE0, 0x7B, 0x7B),
    mascot: Rgb::new(0xDF, 0xE6, 0xF2),
    mascot_ink: Rgb::new(0x10, 0x14, 0x1A),
};

/// Nothing below 7:1 for body text, 4.5:1 for secondary.
pub const CONTRAST: Theme = Theme {
    id: ThemeId::Contrast,
    canvas: Rgb::new(0x00, 0x00, 0x00),
    panel: Rgb::new(0x0A, 0x0A, 0x0A),
    raised: Rgb::new(0x16, 0x16, 0x16),
    border: Rgb::new(0x4A, 0x4A, 0x4A),
    text: Rgb::new(0xFF, 0xFF, 0xFF),
    muted: Rgb::new(0xC8, 0xC8, 0xC8),
    faint: Rgb::new(0x9A, 0x9A, 0x9A),
    accent: Rgb::new(0xFF, 0xD4, 0x00),
    focus: Rgb::new(0xFF, 0xFF, 0xFF),
    success: Rgb::new(0x8C, 0xD6, 0x9E),
    warning: Rgb::new(0xFF, 0xC4, 0x5C),
    danger: Rgb::new(0xFF, 0x8F, 0x8F),
    mascot: Rgb::new(0xFF, 0xFF, 0xFF),
    mascot_ink: Rgb::new(0x00, 0x00, 0x00),
};

impl Theme {
    /// Every theme we ship, in the order the picker lists them.
    #[must_use]
    pub const fn all() -> [Theme; 3] {
        [HARNESS, NIGHT, CONTRAST]
    }

    /// Look a theme up by id.
    #[must_use]
    pub const fn by_id(id: ThemeId) -> Theme {
        match id {
            ThemeId::Harness => HARNESS,
            ThemeId::Night => NIGHT,
            ThemeId::Contrast => CONTRAST,
        }
    }

    /// The colour a surface at a given elevation is drawn in.
    #[must_use]
    pub const fn surface(&self, level: Surface) -> Rgb {
        match level {
            Surface::Canvas => self.canvas,
            Surface::Panel => self.panel,
            Surface::Raised => self.raised,
            Surface::Border => self.border,
        }
    }

    /// The colour for a status word, paired with [`Status::label`] and an icon in
    /// every view: colour alone never carries the meaning.
    #[must_use]
    pub const fn status(&self, status: Status) -> Rgb {
        match status {
            Status::Neutral => self.muted,
            Status::Success => self.success,
            Status::Warning => self.warning,
            Status::Danger => self.danger,
        }
    }
}

/// Which surface a view is being drawn on.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Surface {
    /// The window background.
    Canvas,
    /// A panel.
    Panel,
    /// A raised card or popover.
    Raised,
    /// A border or divider.
    Border,
}

/// The status vocabulary the whole product shares.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Status {
    /// Nothing to report.
    Neutral,
    /// It worked.
    Success,
    /// It needs attention but is not broken.
    Warning,
    /// It failed, or it is destructive.
    Danger,
}

impl Status {
    /// The word that always accompanies the colour.
    #[must_use]
    pub const fn label(self) -> &'static str {
        match self {
            Status::Neutral => "Info",
            Status::Success => "Done",
            Status::Warning => "Check",
            Status::Danger => "Failed",
        }
    }
}

// ---------------------------------------------------------------------------
// The mascot
// ---------------------------------------------------------------------------

/// What Nib is doing. One state per row of the brief; no extras, no gaps.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mood {
    /// Nothing is happening.
    Idle,
    /// The model is reasoning.
    Thinking,
    /// Text is streaming in.
    Typing,
    /// A tool is executing.
    RunningTool,
    /// A risky action needs a yes.
    WaitingForApproval,
    /// The turn finished well.
    Success,
    /// Something failed.
    Error,
    /// The machine is asleep, or the user asked for quiet.
    Sleeping,
}

impl Mood {
    /// Every mood, in the order a test walks them.
    #[must_use]
    pub const fn all() -> [Mood; 8] {
        [
            Mood::Idle,
            Mood::Thinking,
            Mood::Typing,
            Mood::RunningTool,
            Mood::WaitingForApproval,
            Mood::Success,
            Mood::Error,
            Mood::Sleeping,
        ]
    }

    /// The word a screen reader and a tooltip use.
    #[must_use]
    pub const fn label(self) -> &'static str {
        match self {
            Mood::Idle => "Idle",
            Mood::Thinking => "Thinking",
            Mood::Typing => "Typing",
            Mood::RunningTool => "Running a tool",
            Mood::WaitingForApproval => "Waiting for approval",
            Mood::Success => "Done",
            Mood::Error => "Error",
            Mood::Sleeping => "Sleeping",
        }
    }

    /// A stable element id for views that need one (GPUI requires an id before
    /// an element can take a click handler).
    #[must_use]
    pub const fn id(self) -> &'static str {
        match self {
            Mood::Idle => "mood-idle",
            Mood::Thinking => "mood-thinking",
            Mood::Typing => "mood-typing",
            Mood::RunningTool => "mood-running-tool",
            Mood::WaitingForApproval => "mood-waiting-for-approval",
            Mood::Success => "mood-success",
            Mood::Error => "mood-error",
            Mood::Sleeping => "mood-sleeping",
        }
    }

    /// Whether the mood is asking the user for something.
    #[must_use]
    pub const fn needs_you(self) -> bool {
        matches!(self, Mood::WaitingForApproval | Mood::Error)
    }

    /// Target rig values: `(lift, tilt, scale, eyes, mouth, glow)`.
    ///
    /// Units are logical pixels for lift, degrees for tilt, a multiplier for
    /// scale, and `0.0..=1.0` for the face and the glow.
    const fn targets(self) -> (f32, f32, f32, f32, f32, f32) {
        match self {
            Mood::Idle => (0.0, 0.0, 1.0, 1.0, 0.08, 0.0),
            Mood::Thinking => (1.5, -6.0, 0.98, 0.72, 0.0, 0.35),
            Mood::Typing => (0.8, 1.5, 1.0, 0.92, 0.2, 0.15),
            Mood::RunningTool => (2.5, 4.0, 1.01, 0.45, 0.0, 0.5),
            Mood::WaitingForApproval => (3.5, -2.0, 1.03, 1.0, 0.18, 1.0),
            Mood::Success => (4.5, 3.0, 1.05, 0.55, 0.65, 0.6),
            Mood::Error => (-0.5, 0.0, 0.99, 0.85, -0.35, 0.2),
            Mood::Sleeping => (-1.5, -1.0, 0.97, 0.0, 0.0, 0.0),
        }
    }
}

/// One frame of Nib, ready to draw.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct NibPose {
    /// Vertical offset in logical pixels: positive is up.
    pub lift: f32,
    /// Rotation in degrees, around the body's centre.
    pub tilt: f32,
    /// Uniform scale multiplier.
    pub scale: f32,
    /// `0.0` closed, `1.0` wide open.
    pub eyes_open: f32,
    /// `-1.0` frown, `0.0` flat, `1.0` open smile.
    pub mouth: f32,
    /// How strongly the approval glow is on.
    pub glow: f32,
    /// Live particles; always zero under reduced motion.
    pub particles: u32,
}

/// A tiny deterministic generator, so a screenshot and a test see the same
/// blinks. No dependency on `rand`: the sequence only has to be unremarkable,
/// not cryptographic.
#[derive(Clone, Copy, Debug)]
struct Rattle(u32);

impl Rattle {
    const fn new(seed: u32) -> Self {
        // Zero is the one seed xorshift cannot leave.
        Self(if seed == 0 { 0x9E37_79B9 } else { seed })
    }

    /// The next value, in `0.0..1.0`.
    fn next_unit(&mut self) -> f32 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.0 = x;
        (x >> 8) as f32 / 16_777_216.0
    }
}

/// Advance one spring, or snap it when the platform asked for reduced motion.
fn integrate(
    preference: MotionPreference,
    spring: Spring,
    value: &mut SpringValue,
    target: f32,
    dt: f32,
) {
    match preference.spring(spring) {
        Some(spring) => spring.step(value, target, dt),
        None => {
            value.position = target;
            value.velocity = 0.0;
        }
    }
}

const BLINK_PERIOD: f32 = 4.2;
const BLINK_DURATION: f32 = 0.12;
/// How many particles a success burst starts with. Views normalise against this
/// rather than hard-coding the number.
pub const BURST_PARTICLES: f32 = 28.0;
const BURST_DECAY: f32 = 46.0;

/// Nib, the mascot: eight moods, one rig, no renderer.
///
/// The rig is four springs (lift, tilt, scale, eyes) plus a mouth value that
/// follows the eyes, a glow, a particle burst and a blink. Everything is driven
/// by [`Nib::tick`], so the same sequence of ticks produces the same pose on
/// every platform — which is what makes the animations testable.
#[derive(Clone, Debug)]
pub struct Nib {
    mood: Mood,
    preference: MotionPreference,
    clock: f32,
    lift: SpringValue,
    tilt: SpringValue,
    scale: SpringValue,
    eyes: SpringValue,
    mouth: SpringValue,
    glow: SpringValue,
    particles: f32,
    blinks_at: f32,
    blinking_for: f32,
    rattle: Rattle,
    pose: NibPose,
}

impl Nib {
    /// A mascot at rest in [`Mood::Idle`].
    #[must_use]
    pub fn new(preference: MotionPreference) -> Self {
        let (lift, tilt, scale, eyes, mouth, glow) = Mood::Idle.targets();
        let pose = NibPose {
            lift,
            tilt,
            scale,
            eyes_open: eyes,
            mouth,
            glow,
            particles: 0,
        };
        Self {
            mood: Mood::Idle,
            preference,
            clock: 0.0,
            lift: SpringValue::new(lift),
            tilt: SpringValue::new(tilt),
            scale: SpringValue::new(scale),
            eyes: SpringValue::new(eyes),
            mouth: SpringValue::new(mouth),
            glow: SpringValue::new(glow),
            particles: 0.0,
            blinks_at: BLINK_PERIOD,
            blinking_for: 0.0,
            rattle: Rattle::new(0x5EED),
            pose,
        }
    }

    /// The current mood.
    #[must_use]
    pub const fn mood(&self) -> Mood {
        self.mood
    }

    /// The pose from the last tick.
    #[must_use]
    pub const fn pose(&self) -> NibPose {
        self.pose
    }

    /// Change mood. Takes effect on the next tick: nothing is queued, so a mood
    /// change can never sit in front of the user's input.
    pub fn set_mood(&mut self, mood: Mood) {
        if mood == self.mood {
            return;
        }
        self.mood = mood;
        // A celebration is a burst, not a permanent state; an error shakes once.
        if mood == Mood::Success && self.preference.allows_particles() {
            self.particles = BURST_PARTICLES;
        }
        if mood == Mood::Error {
            // Borrow the burst clock for the shake: it decays the same way.
            self.particles = self.particles.max(1.0);
        }
    }

    /// Adopt a new motion preference (the OS setting can change while running).
    pub fn set_preference(&mut self, preference: MotionPreference) {
        self.preference = preference;
        if !preference.allows_particles() {
            self.particles = 0.0;
        }
    }

    /// The motion preference in force.
    #[must_use]
    pub const fn preference(&self) -> MotionPreference {
        self.preference
    }

    /// Whether another frame would change anything visible.
    ///
    /// A view uses this to stop asking for frames instead of burning a core on a
    /// mascot that has nothing to show. The working moods are continuous:
    /// thinking, typing, running a tool and waiting for approval all keep
    /// moving. Success and Error are transient - they animate for their burst or
    /// their shake and then rest. Idle and Sleeping are static by design.
    #[must_use]
    pub fn wants_frames(&self) -> bool {
        let continuous = matches!(
            self.mood,
            Mood::Thinking | Mood::Typing | Mood::RunningTool | Mood::WaitingForApproval
        );
        continuous || self.particles > 0.0
    }

    /// Advance the rig by `dt` seconds and return the new pose.
    pub fn tick(&mut self, dt: f32) -> NibPose {
        let dt = if dt.is_finite() && dt > 0.0 {
            dt.min(acx_motion::MAX_DT)
        } else {
            0.0
        };
        self.clock += dt;

        let (lift, tilt, scale, eyes, mouth, glow) = self.mood.targets();

        // Breathing and the idle sway. Suppressed entirely under reduced motion:
        // a still mascot is a correct mascot.
        let (breath, sway) = if self.preference.uses_springs() {
            let breath = (self.clock * 1.9).sin() * 0.008;
            let sway = (self.clock * 0.7).sin() * 0.6;
            (breath, sway)
        } else {
            (0.0, 0.0)
        };

        // An error shakes: a decaying 18 Hz wobble layered on the tilt.
        let shake = if self.mood == Mood::Error && self.preference.uses_springs() {
            (self.clock * 18.0).sin() * self.particles.min(1.0) * 3.5
        } else {
            0.0
        };

        let preference = self.preference;
        integrate(preference, Spring::SNAPPY, &mut self.lift, lift, dt);
        integrate(
            preference,
            Spring::SNAPPY,
            &mut self.tilt,
            tilt + sway + shake,
            dt,
        );
        integrate(
            preference,
            Spring::GENTLE,
            &mut self.scale,
            scale + breath,
            dt,
        );
        integrate(preference, Spring::SNAPPY, &mut self.eyes, eyes, dt);
        integrate(preference, Spring::GENTLE, &mut self.mouth, mouth, dt);
        integrate(preference, Spring::GENTLE, &mut self.glow, glow, dt);

        // Blinking only matters while the eyes are open and the mood is awake.
        let awake = self.mood != Mood::Sleeping && eyes > 0.2;
        if awake && self.preference.uses_springs() {
            self.blinks_at -= dt;
            if self.blinks_at <= 0.0 {
                self.blinks_at = BLINK_PERIOD + self.rattle.next_unit() * 1.8;
                self.blinking_for = BLINK_DURATION;
            }
            if self.blinking_for > 0.0 {
                self.blinking_for = (self.blinking_for - dt).max(0.0);
            }
        } else {
            self.blinking_for = 0.0;
        }
        let lid = if self.blinking_for > 0.0 { 0.05 } else { 1.0 };

        // Particles fade; the shake reads the same value.
        if self.particles > 0.0 {
            self.particles = (self.particles - BURST_DECAY * dt).max(0.0);
        }

        self.pose = NibPose {
            lift: self.lift.position,
            tilt: self.tilt.position,
            scale: self.scale.position,
            eyes_open: (self.eyes.position * lid).clamp(0.0, 1.0),
            mouth: self.mouth.position.clamp(-1.0, 1.0),
            glow: self.glow.position.clamp(0.0, 1.0),
            particles: if self.preference.allows_particles() {
                self.particles.round() as u32
            } else {
                0
            },
        };
        self.pose
    }
}

// ---------------------------------------------------------------------------
// Panels
// ---------------------------------------------------------------------------

/// A draggable split ratio driven by a spring.
///
/// The divider is never held hostage by its own animation: [`Split::set`] stores
/// the intent immediately, and the value springs toward it. Under reduced motion
/// it arrives on the first tick.
#[derive(Clone, Debug)]
pub struct Split {
    spring: Spring,
    value: SpringValue,
    target: f32,
    min: f32,
    max: f32,
}

impl Split {
    /// A split at `fraction`, clamped into `min..=max`.
    #[must_use]
    pub fn new(fraction: f32, min: f32, max: f32) -> Self {
        let (min, max) = (min.min(max), min.max(max));
        let start = fraction.clamp(min, max);
        Self {
            spring: Spring::SNAPPY,
            value: SpringValue::new(start),
            target: start,
            min,
            max,
        }
    }

    /// Use a different spring, e.g. [`Spring::GENTLE`] for a large pane.
    #[must_use]
    pub fn with_spring(mut self, spring: Spring) -> Self {
        self.spring = spring;
        self
    }

    /// Ask for a new ratio. Clamped immediately; the pixels catch up.
    pub fn set(&mut self, fraction: f32) {
        if fraction.is_finite() {
            self.target = fraction.clamp(self.min, self.max);
        }
    }

    /// What the divider was asked to be.
    #[must_use]
    pub const fn target(&self) -> f32 {
        self.target
    }

    /// Where the divider is drawn right now.
    #[must_use]
    pub const fn fraction(&self) -> f32 {
        self.value.position
    }

    /// Advance by `dt` seconds and return the drawn ratio.
    pub fn tick(&mut self, dt: f32, preference: MotionPreference) -> f32 {
        let dt = if dt.is_finite() && dt > 0.0 {
            dt.min(acx_motion::MAX_DT)
        } else {
            0.0
        };
        match preference.spring(self.spring) {
            Some(spring) => spring.step(&mut self.value, self.target, dt),
            None => {
                self.value.position = self.target;
                self.value.velocity = 0.0;
            }
        }
        // A spring with overshoot can leave the legal range for a frame; the
        // clamp is what stops a pane from eating the window.
        self.value.position = self.value.position.clamp(self.min, self.max);
        self.value.position
    }

    /// Whether the divider has stopped moving.
    #[must_use]
    pub fn is_settled(&self) -> bool {
        self.spring.is_settled(&self.value, self.target)
    }
}

/// Staggered reveal timing for a list of items.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stagger {
    /// Delay between consecutive items, in seconds.
    pub per_item: f32,
    /// Cap on the total delay, so a long list does not crawl.
    pub max_delay: f32,
}

impl Stagger {
    /// The default reveal: 22 ms apart, never more than 220 ms total.
    pub const DEFAULT: Stagger = Stagger {
        per_item: 0.022,
        max_delay: 0.22,
    };

    /// Delay before item `index` starts moving, in seconds.
    #[must_use]
    pub fn delay(&self, index: usize, preference: MotionPreference) -> f32 {
        if !preference.uses_springs() {
            return 0.0;
        }
        let index = index as f32;
        (index * self.per_item).min(self.max_delay)
    }
}

impl Default for Stagger {
    fn default() -> Self {
        Self::DEFAULT
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_theme_keeps_body_text_readable() {
        for theme in Theme::all() {
            let theme_id = theme.id;
            for surface in [Surface::Canvas, Surface::Panel, Surface::Raised] {
                let background = theme.surface(surface);
                let text = contrast_ratio(theme.text, background);
                let muted = contrast_ratio(theme.muted, background);
                let faint = contrast_ratio(theme.faint, background);
                assert!(
                    text >= 7.0,
                    "{theme_id:?}/{surface:?} body text contrast {text:.2} is below AAA"
                );
                assert!(
                    muted >= 4.5,
                    "{theme_id:?}/{surface:?} secondary contrast {muted:.2} is below AA"
                );
                assert!(
                    faint >= 3.0,
                    "{theme_id:?}/{surface:?} tertiary contrast {faint:.2} is below the floor"
                );
            }
        }
    }

    #[test]
    fn status_colours_stay_visible_on_every_surface() {
        for theme in Theme::all() {
            for status in [
                Status::Neutral,
                Status::Success,
                Status::Warning,
                Status::Danger,
            ] {
                let theme_id = theme.id;
                for surface in [Surface::Canvas, Surface::Panel, Surface::Raised] {
                    let ratio = contrast_ratio(theme.status(status), theme.surface(surface));
                    assert!(
                        ratio >= 3.0,
                        "{theme_id:?} {status:?} on {surface:?} is {ratio:.2}"
                    );
                }
            }
        }
    }

    #[test]
    fn focus_rings_are_visible_on_every_surface() {
        for theme in Theme::all() {
            let theme_id = theme.id;
            for surface in [Surface::Canvas, Surface::Panel, Surface::Raised] {
                assert!(
                    contrast_ratio(theme.focus, theme.surface(surface)) >= 3.0,
                    "{theme_id:?} focus ring vanishes on {surface:?}"
                );
            }
        }
    }

    #[test]
    fn the_harness_theme_is_actually_greyscale() {
        // "Near-zero chrome" means no hue anywhere in the surfaces or the text:
        // status colours are the only saturated tokens, and they are muted.
        let grey = [HARNESS.canvas, HARNESS.panel, HARNESS.raised, HARNESS.text];
        for colour in grey {
            let spread =
                colour.r.max(colour.g).max(colour.b) - colour.r.min(colour.g).min(colour.b);
            assert!(spread <= 4, "{} is not grey", colour.css());
        }
    }

    #[test]
    fn themes_are_looked_up_by_id() {
        for theme in Theme::all() {
            assert_eq!(Theme::by_id(theme.id), theme);
        }
    }

    #[test]
    fn colours_convert_to_the_formats_the_renderers_want() {
        let ink = Rgb::new(0x12, 0x34, 0x56);
        assert_eq!(ink.hex(), 0x0012_3456);
        assert_eq!(ink.css(), "#123456");
        assert_eq!(Rgb::new(0x00, 0x00, 0x00).relative_luminance(), 0.0);
        assert!((Rgb::new(0xFF, 0xFF, 0xFF).relative_luminance() - 1.0).abs() < 1e-6);
        assert!((contrast_ratio(Rgb::new(0, 0, 0), Rgb::new(255, 255, 255)) - 21.0).abs() < 0.05);
    }

    #[test]
    fn mixing_walks_the_line_and_clamps_outside_it() {
        let a = Rgb::new(0, 0, 0);
        let b = Rgb::new(200, 100, 40);
        assert_eq!(a.mix(b, 0.0), a);
        assert_eq!(a.mix(b, 1.0), b);
        assert_eq!(a.mix(b, 0.5), Rgb::new(100, 50, 20));
        assert_eq!(a.mix(b, -3.0), a);
        assert_eq!(a.mix(b, 4.0), b);
    }

    #[test]
    fn every_mood_has_a_unique_element_id() {
        let mut seen: Vec<&'static str> = Vec::new();
        for mood in Mood::all() {
            assert!(!seen.contains(&mood.id()), "{:?} reuses an id", mood);
            seen.push(mood.id());
        }
    }

    #[test]
    fn every_mood_has_a_label_and_the_alerting_ones_say_so() {
        assert_eq!(Mood::all().len(), 8);
        for mood in Mood::all() {
            assert!(!mood.label().is_empty());
        }
        assert!(Mood::WaitingForApproval.needs_you());
        assert!(Mood::Error.needs_you());
        assert!(!Mood::Typing.needs_you());
    }

    #[test]
    fn a_fresh_mascot_is_idle_and_still() {
        let nib = Nib::new(MotionPreference::Full);
        assert_eq!(nib.mood(), Mood::Idle);
        let pose = nib.pose();
        assert!((pose.scale - 1.0).abs() < 1e-6);
        assert_eq!(pose.particles, 0);
        assert!(pose.eyes_open > 0.9);
    }

    #[test]
    fn every_mood_moves_the_rig_somewhere_distinct() {
        // Settle each mood, then require every pair to differ visibly. One tick
        // is not enough to judge: all springs start from the same idle pose.
        let mut settled: Vec<(Mood, NibPose)> = Vec::new();
        for mood in Mood::all() {
            let mut nib = Nib::new(MotionPreference::Full);
            nib.set_mood(mood);
            let mut pose = nib.pose();
            for _ in 0..90 {
                pose = nib.tick(1.0 / 60.0);
            }
            settled.push((mood, pose));
        }
        for (index, (mood_a, a)) in settled.iter().enumerate() {
            for (mood_b, b) in settled.iter().skip(index + 1) {
                let differs = (a.lift - b.lift).abs() > 0.5
                    || (a.tilt - b.tilt).abs() > 1.0
                    || (a.eyes_open - b.eyes_open).abs() > 0.05
                    || (a.glow - b.glow).abs() > 0.1;
                assert!(differs, "{mood_a:?} and {mood_b:?} look the same");
            }
        }
    }

    #[test]
    fn sleeping_closes_the_eyes_and_never_blinks_them_open() {
        let mut nib = Nib::new(MotionPreference::Full);
        nib.set_mood(Mood::Sleeping);
        // The eyelid springs shut over the first few frames; after that it stays
        // shut for three seconds, which is longer than two blink periods.
        for _ in 0..30 {
            nib.tick(1.0 / 60.0);
        }
        for _ in 0..180 {
            let pose = nib.tick(1.0 / 60.0);
            assert!(pose.eyes_open < 0.05, "eyes opened while asleep");
        }
    }

    #[test]
    fn a_window_only_asks_for_frames_when_a_frame_would_show_something() {
        let mut nib = Nib::new(MotionPreference::Full);
        assert!(
            !nib.wants_frames(),
            "an idle mascot must not animate forever"
        );
        nib.set_mood(Mood::Sleeping);
        assert!(!nib.wants_frames());
        nib.set_mood(Mood::RunningTool);
        assert!(nib.wants_frames());
        nib.set_mood(Mood::Idle);
        assert!(!nib.wants_frames(), "back to rest, back to no frames");

        // Success is transient: it animates for its burst, then rests.
        nib.set_mood(Mood::Success);
        assert!(nib.wants_frames(), "the burst needs frames");
        for _ in 0..90 {
            nib.tick(1.0 / 60.0);
        }
        assert!(!nib.wants_frames(), "the burst is over; stop drawing");

        // The working moods never rest, so the frames keep coming.
        nib.set_mood(Mood::WaitingForApproval);
        for _ in 0..600 {
            nib.tick(1.0 / 60.0);
        }
        assert!(nib.wants_frames(), "an approval prompt is still live");
    }

    #[test]
    fn success_bursts_then_clears() {
        let mut nib = Nib::new(MotionPreference::Full);
        nib.set_mood(Mood::Success);
        let first = nib.tick(1.0 / 60.0);
        assert!(first.particles > 20, "burst was {}", first.particles);
        for _ in 0..90 {
            nib.tick(1.0 / 60.0);
        }
        assert_eq!(nib.pose().particles, 0, "particles must not linger");
    }

    #[test]
    fn reduced_motion_snaps_and_never_particles() {
        let mut nib = Nib::new(MotionPreference::Reduced);
        nib.set_mood(Mood::Success);
        let (lift, tilt, scale, eyes, mouth, glow) = Mood::Success.targets();
        let pose = nib.tick(1.0 / 60.0);
        assert_eq!(pose.particles, 0);
        assert!((pose.lift - lift).abs() < 1e-3);
        assert!((pose.tilt - tilt).abs() < 1e-3);
        assert!((pose.scale - scale).abs() < 1e-3);
        assert!((pose.eyes_open - eyes).abs() < 1e-3);
        assert!((pose.mouth - mouth).abs() < 1e-3);
        assert!((pose.glow - glow).abs() < 1e-3);
    }

    #[test]
    fn removing_the_preference_mid_burst_kills_the_particles() {
        let mut nib = Nib::new(MotionPreference::Full);
        nib.set_mood(Mood::Success);
        assert!(nib.tick(1.0 / 60.0).particles > 0);
        nib.set_preference(MotionPreference::Reduced);
        assert_eq!(nib.tick(1.0 / 60.0).particles, 0);
        assert_eq!(nib.preference(), MotionPreference::Reduced);
    }

    #[test]
    fn a_mood_change_never_teleports_the_body() {
        let mut nib = Nib::new(MotionPreference::Full);
        for _ in 0..30 {
            nib.tick(1.0 / 60.0);
        }
        let before = nib.pose();
        nib.set_mood(Mood::WaitingForApproval);
        let after = nib.tick(1.0 / 60.0);
        assert!(
            (after.lift - before.lift).abs() < 2.0,
            "lift jumped from {} to {} in one frame",
            before.lift,
            after.lift
        );
        assert!((after.scale - before.scale).abs() < 0.02);
    }

    #[test]
    fn a_long_frame_is_clamped_instead_of_exploding_the_rig() {
        let mut nib = Nib::new(MotionPreference::Full);
        nib.set_mood(Mood::Thinking);
        let pose = nib.tick(9.0);
        assert!(pose.lift.is_finite() && pose.tilt.is_finite() && pose.scale.is_finite());
        let pose = nib.tick(f32::NAN);
        assert!(pose.lift.is_finite());
        let pose = nib.tick(-1.0);
        assert!(pose.lift.is_finite());
    }

    #[test]
    fn blinking_is_deterministic_for_a_given_seed() {
        fn run() -> Vec<i32> {
            let mut nib = Nib::new(MotionPreference::Full);
            (0..600)
                .map(|_| (nib.tick(1.0 / 60.0).eyes_open * 100.0) as i32)
                .collect()
        }
        assert_eq!(run(), run(), "the same ticks must draw the same frames");
        // And the blink actually happens: an eyelid at 5% shows up in 10 seconds.
        assert!(run().iter().any(|&e| e < 20), "no blink in 10 seconds");
    }

    #[test]
    fn a_split_clamps_its_intent_immediately() {
        let mut split = Split::new(0.3, 0.18, 0.7);
        split.set(0.95);
        assert!((split.target() - 0.7).abs() < 1e-6);
        split.set(-4.0);
        assert!((split.target() - 0.18).abs() < 1e-6);
        split.set(f32::NAN);
        assert!((split.target() - 0.18).abs() < 1e-6, "NaN must not move it");
    }

    #[test]
    fn a_split_reaches_its_target_without_overshooting_the_window() {
        let mut split = Split::new(0.3, 0.18, 0.7);
        split.set(0.7);
        for _ in 0..40 {
            let fraction = split.tick(1.0 / 60.0, MotionPreference::Full);
            assert!((0.18..=0.7).contains(&fraction), "drawn at {fraction}");
        }
        assert!((split.fraction() - 0.7).abs() < 0.01);
        assert!(split.is_settled());
    }

    #[test]
    fn a_reduced_motion_split_arrives_on_the_next_frame() {
        let mut split = Split::new(0.3, 0.18, 0.7);
        split.set(0.6);
        let fraction = split.tick(1.0 / 60.0, MotionPreference::Reduced);
        assert!((fraction - 0.6).abs() < 1e-6);
    }

    #[test]
    fn stagger_is_capped_and_disappears_with_reduced_motion() {
        let stagger = Stagger::default();
        assert_eq!(stagger.delay(0, MotionPreference::Full), 0.0);
        assert!((stagger.delay(3, MotionPreference::Full) - 0.066).abs() < 1e-6);
        assert!((stagger.delay(10_000, MotionPreference::Full) - 0.22).abs() < 1e-6);
        assert_eq!(stagger.delay(10_000, MotionPreference::Reduced), 0.0);
    }
}
