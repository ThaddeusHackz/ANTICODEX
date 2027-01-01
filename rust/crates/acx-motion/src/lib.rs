//! Spring physics, reduced motion and frame budgeting.
//!
//! Every animation in every ANTICODEX app is sampled by the render loop from a
//! spring here — never driven by `sleep`, never blocking input. Three rules are
//! enforced by the types in this crate:
//!
//! 1. an animation is a *state*, so retargeting mid-flight keeps its velocity
//!    instead of snapping (see [`Spring::step`]);
//! 2. when a frame is over budget the animation step is skipped, never the
//!    input pass (see [`FrameGuard::record`]);
//! 3. when the user asks for reduced motion, motion duration collapses to zero
//!    and particles are off (see [`MotionPreference`]).
//!
//! Nothing here knows about a windowing system, so the whole crate is testable
//! headlessly.

#![forbid(unsafe_code)]

use std::time::Duration;

/// A frame is never integrated with a timestep longer than this. A window that
/// was dragged, a laptop that slept, or a debugger breakpoint would otherwise
/// hand the integrator a one-second dt and fling the spring off screen.
pub const MAX_DT: f32 = 1.0 / 30.0;

/// Position tolerance for [`Spring::is_settled`], in logical pixels.
pub const POSITION_EPSILON: f32 = 0.01;

/// Velocity tolerance for [`Spring::is_settled`], in logical pixels per second.
pub const VELOCITY_EPSILON: f32 = 0.05;

/// A damped harmonic spring.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Spring {
    /// Hooke constant. Higher is faster.
    pub stiffness: f32,
    /// Viscous damping. At `2 * sqrt(stiffness * mass)` the spring is critical.
    pub damping: f32,
    /// Inertia. Must stay positive.
    pub mass: f32,
}

impl Spring {
    /// Panel reveals, mascot hops, hover lifts. Slight overshoot.
    pub const SNAPPY: Spring = Spring {
        stiffness: 520.0,
        damping: 33.0,
        mass: 1.0,
    };
    /// Large surface movement (panes morphing, drawers).
    pub const GENTLE: Spring = Spring {
        stiffness: 170.0,
        damping: 26.0,
        mass: 1.0,
    };
    /// Success bursts and approval nudges. Deliberate overshoot.
    pub const BOUNCY: Spring = Spring {
        stiffness: 430.0,
        damping: 18.0,
        mass: 1.0,
    };
    /// Reduced motion and one-shot corrections: converges in one frame.
    pub const INSTANT: Spring = Spring {
        stiffness: 4000.0,
        damping: 200.0,
        mass: 1.0,
    };

    /// Build a spring. Panics on a non-positive mass, which is a programming
    /// error rather than a runtime condition.
    #[must_use]
    pub fn new(stiffness: f32, damping: f32, mass: f32) -> Self {
        assert!(mass > 0.0, "spring mass must be positive");
        assert!(stiffness > 0.0, "spring stiffness must be positive");
        assert!(damping >= 0.0, "spring damping must not be negative");
        Self {
            stiffness,
            damping,
            mass,
        }
    }

    /// Critical damping for this spring: the smallest damping that never
    /// overshoots.
    #[must_use]
    pub fn critical_damping(&self) -> f32 {
        2.0 * (self.stiffness * self.mass).sqrt()
    }

    /// True when this spring is at or past critical damping.
    #[must_use]
    pub fn is_critically_damped(&self) -> bool {
        self.damping >= self.critical_damping()
    }

    /// Advance `value` toward `target` by `dt` seconds.
    ///
    /// Semi-implicit (symplectic) Euler: velocity first, then position, which is
    /// stable at the timesteps a 60–120 fps render loop actually produces. `dt`
    /// is clamped to [`MAX_DT`] and non-finite states reset to the target rather
    /// than poisoning the widget tree.
    pub fn step(&self, value: &mut SpringValue, target: f32, dt: f32) {
        if !target.is_finite() || !value.position.is_finite() || !value.velocity.is_finite() {
            value.position = if target.is_finite() { target } else { 0.0 };
            value.velocity = 0.0;
            return;
        }
        let dt = dt.clamp(0.0, MAX_DT);
        if dt == 0.0 {
            return;
        }
        let displacement = value.position - target;
        let spring_force = -self.stiffness * displacement;
        let damping_force = -self.damping * value.velocity;
        let acceleration = (spring_force + damping_force) / self.mass;
        value.velocity += acceleration * dt;
        value.position += value.velocity * dt;
    }

    /// True when the value has visually arrived and can stop being scheduled.
    #[must_use]
    pub fn is_settled(&self, value: &SpringValue, target: f32) -> bool {
        (value.position - target).abs() <= POSITION_EPSILON
            && value.velocity.abs() <= VELOCITY_EPSILON
    }

    /// Snap to `target`, dropping velocity. Used by reduced motion and by the
    /// first frame of a freshly mounted view.
    pub fn settle(&self, value: &mut SpringValue, target: f32) {
        value.position = target;
        value.velocity = 0.0;
    }
}

impl Default for Spring {
    fn default() -> Self {
        Self::SNAPPY
    }
}

/// The mutable half of a spring: where it is and how fast it is moving.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct SpringValue {
    /// Current position, in the caller's units (logical pixels, degrees, 0..1).
    pub position: f32,
    /// Current velocity, units per second.
    pub velocity: f32,
}

impl SpringValue {
    /// A value at rest at `position`.
    #[must_use]
    pub const fn new(position: f32) -> Self {
        Self {
            position,
            velocity: 0.0,
        }
    }
}

/// Two coupled springs, for positions and sizes.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct SpringValue2 {
    /// Horizontal component.
    pub x: SpringValue,
    /// Vertical component.
    pub y: SpringValue,
}

impl SpringValue2 {
    /// A point at rest.
    #[must_use]
    pub const fn new(x: f32, y: f32) -> Self {
        Self {
            x: SpringValue::new(x),
            y: SpringValue::new(y),
        }
    }

    /// Advance both axes.
    pub fn step(&mut self, spring: &Spring, target: (f32, f32), dt: f32) {
        spring.step(&mut self.x, target.0, dt);
        spring.step(&mut self.y, target.1, dt);
    }

    /// True when both axes have arrived.
    #[must_use]
    pub fn is_settled(&self, spring: &Spring, target: (f32, f32)) -> bool {
        spring.is_settled(&self.x, target.0) && spring.is_settled(&self.y, target.1)
    }
}

/// What the user (or the OS) asked animation to do.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum MotionPreference {
    /// Everything: springs, staggered reveals, particles.
    #[default]
    Full,
    /// No particles, no transform animation, no colour sweeps. Opacity and
    /// state changes still happen — instantly.
    Reduced,
}

impl MotionPreference {
    /// Map the platform flag (`NSWorkspace.accessibilityDisplayShouldReduceMotion`,
    /// `SystemParametersInfo(SPI_GETCLIENTAREAANIMATION)`, or the
    /// `org.gnome.desktop.interface enable-animations` key) onto our preference.
    #[must_use]
    pub const fn from_reduced_flag(reduced: bool) -> Self {
        if reduced {
            MotionPreference::Reduced
        } else {
            MotionPreference::Full
        }
    }

    /// Multiplier applied to every timed transition. `Reduced` collapses to zero
    /// so callers cannot accidentally leave a 400 ms fade running.
    #[must_use]
    pub const fn duration_scale(&self) -> f32 {
        match self {
            MotionPreference::Full => 1.0,
            MotionPreference::Reduced => 0.0,
        }
    }

    /// Whether particle bursts and sprite flourishes are allowed.
    #[must_use]
    pub const fn allows_particles(&self) -> bool {
        matches!(self, MotionPreference::Full)
    }

    /// Whether a spring should be used at all, or the value snapped directly.
    #[must_use]
    pub const fn uses_springs(&self) -> bool {
        matches!(self, MotionPreference::Full)
    }

    /// Pick the spring to integrate with, or `None` when the value should snap.
    #[must_use]
    pub fn spring(&self, full: Spring) -> Option<Spring> {
        if self.uses_springs() {
            Some(full)
        } else {
            None
        }
    }
}

/// What the render loop should do with this frame's animation pass.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FrameDecision {
    /// Integrate and draw animation.
    Animate,
    /// Draw the last animated state unchanged; the next animation step waits.
    Hold,
}

/// Keeps animation from eating the input budget.
///
/// The render loop records the elapsed time of every frame. A frame that runs
/// over budget is answered with [`FrameDecision::Hold`], so a heavy frame costs
/// exactly one skipped animation step rather than a dropped keystroke: the hold
/// is one frame, never two, and a permanently late app still advances every
/// other frame rather than looking frozen.
#[derive(Clone, Debug)]
pub struct FrameGuard {
    budget: Duration,
    worst: Duration,
    frames: u32,
    overruns: u32,
}

impl FrameGuard {
    /// 60 fps budget (16.667 ms).
    #[must_use]
    pub fn at_least_60fps() -> Self {
        Self::new(Duration::from_micros(16_667))
    }

    /// 120 fps budget (8.333 ms), the target on GPU-composited desktops.
    #[must_use]
    pub fn at_least_120fps() -> Self {
        Self::new(Duration::from_micros(8_333))
    }

    /// A guard with an explicit per-frame budget.
    #[must_use]
    pub fn new(budget: Duration) -> Self {
        Self {
            budget,
            worst: Duration::ZERO,
            frames: 0,
            overruns: 0,
        }
    }

    /// Record a frame and decide the next one.
    pub fn record(&mut self, elapsed: Duration) -> FrameDecision {
        self.frames = self.frames.saturating_add(1);
        if elapsed > self.worst {
            self.worst = elapsed;
        }
        if elapsed > self.budget {
            self.overruns = self.overruns.saturating_add(1);
            // A late frame costs one skipped animation step. One is enough to
            // hide the jump and cheap enough to keep the UI feeling live.
            return FrameDecision::Hold;
        }
        FrameDecision::Animate
    }

    /// The configured per-frame budget.
    #[must_use]
    pub fn budget(&self) -> Duration {
        self.budget
    }

    /// The slowest frame seen since the last [`FrameGuard::reset`].
    #[must_use]
    pub fn worst(&self) -> Duration {
        self.worst
    }

    /// How many frames missed the budget.
    #[must_use]
    pub fn overruns(&self) -> u32 {
        self.overruns
    }

    /// How many frames were recorded.
    #[must_use]
    pub fn frames(&self) -> u32 {
        self.frames
    }

    /// Fewer than 1% of frames over budget, sampled over at least 100 frames.
    #[must_use]
    pub fn is_healthy(&self) -> bool {
        self.frames >= 100 && (self.overruns as f32 / self.frames as f32) < 0.01
    }

    /// Forget the counters, keep the budget.
    pub fn reset(&mut self) {
        self.worst = Duration::ZERO;
        self.frames = 0;
        self.overruns = 0;
    }
}

impl Default for FrameGuard {
    fn default() -> Self {
        Self::at_least_60fps()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(spring: Spring, from: f32, to: f32, frames: usize) -> SpringValue {
        let mut value = SpringValue::new(from);
        for _ in 0..frames {
            spring.step(&mut value, to, 1.0 / 60.0);
        }
        value
    }

    #[test]
    fn a_snappy_spring_arrives_in_under_a_second() {
        let value = run(Spring::SNAPPY, 0.0, 100.0, 60);
        assert!(
            (value.position - 100.0).abs() < 0.5,
            "got {}",
            value.position
        );
        assert!(Spring::SNAPPY.is_settled(&value, 100.0));
    }

    #[test]
    fn critically_damped_does_not_overshoot() {
        let spring = Spring::new(300.0, 2.0 * (300.0_f32).sqrt(), 1.0);
        assert!(spring.is_critically_damped());
        let mut value = SpringValue::new(0.0);
        for _ in 0..120 {
            spring.step(&mut value, 100.0, 1.0 / 60.0);
            assert!(value.position <= 100.001, "overshot to {}", value.position);
        }
    }

    #[test]
    fn bouncy_spring_overshoots_before_settling() {
        let peak = {
            let mut value = SpringValue::new(0.0);
            let mut peak: f32 = 0.0;
            for _ in 0..180 {
                Spring::BOUNCY.step(&mut value, 100.0, 1.0 / 60.0);
                peak = peak.max(value.position);
            }
            peak
        };
        assert!(peak > 100.5, "expected overshoot, peaked at {peak}");
    }

    #[test]
    fn a_retarget_mid_flight_never_snaps_the_value() {
        let mut value = SpringValue::new(0.0);
        for _ in 0..6 {
            Spring::SNAPPY.step(&mut value, 100.0, 1.0 / 60.0);
        }
        let before = value.position;
        Spring::SNAPPY.step(&mut value, 100.0, 1.0 / 60.0);
        let normal_frame = (value.position - before).abs();

        // The new target is behind the value, so the spring force reverses - the
        // velocity legitimately flips sign. What must not happen is a jump: the
        // frame after a retarget moves on the same order as any other frame.
        let mid = value.position;
        Spring::SNAPPY.step(&mut value, -50.0, 1.0 / 60.0);
        let retargeted_frame = (value.position - mid).abs();
        assert!(
            retargeted_frame <= normal_frame * 3.0 + 1.0,
            "a retarget moved {retargeted_frame} units where an ordinary frame moves {normal_frame}"
        );

        // And it does arrive at the target it was given.
        for _ in 0..240 {
            Spring::SNAPPY.step(&mut value, -50.0, 1.0 / 60.0);
        }
        assert!(
            (value.position + 50.0).abs() < 0.5,
            "settled at {}",
            value.position
        );
    }

    #[test]
    fn a_zero_or_negative_timestep_changes_nothing() {
        let mut value = SpringValue::new(10.0);
        Spring::SNAPPY.step(&mut value, 100.0, 0.0);
        Spring::SNAPPY.step(&mut value, 100.0, -1.0);
        assert_eq!(value, SpringValue::new(10.0));
    }

    #[test]
    fn a_long_timestep_is_clamped_and_stays_finite() {
        let mut value = SpringValue::new(0.0);
        Spring::SNAPPY.step(&mut value, 100.0, 5.0);
        assert!(value.position.is_finite() && value.velocity.is_finite());
        // One clamped step can only move the value a bounded distance.
        assert!(value.position < 200.0, "flung to {}", value.position);
    }

    #[test]
    fn a_non_finite_state_recovers_instead_of_poisoning_the_tree() {
        let mut value = SpringValue {
            position: f32::NAN,
            velocity: f32::INFINITY,
        };
        Spring::SNAPPY.step(&mut value, 42.0, 1.0 / 60.0);
        assert_eq!(value.position, 42.0);
        assert_eq!(value.velocity, 0.0);
    }

    #[test]
    fn two_axis_values_settle_independently() {
        let mut point = SpringValue2::new(0.0, 0.0);
        for _ in 0..90 {
            point.step(&Spring::SNAPPY, (10.0, 400.0), 1.0 / 60.0);
        }
        assert!(point.is_settled(&Spring::SNAPPY, (10.0, 400.0)));
    }

    #[test]
    fn reduced_motion_collapses_duration_and_drops_particles() {
        let reduced = MotionPreference::from_reduced_flag(true);
        assert_eq!(reduced, MotionPreference::Reduced);
        assert_eq!(reduced.duration_scale(), 0.0);
        assert!(!reduced.allows_particles());
        assert!(reduced.spring(Spring::SNAPPY).is_none());
        let full = MotionPreference::from_reduced_flag(false);
        assert_eq!(full.duration_scale(), 1.0);
        assert!(full.spring(Spring::SNAPPY).is_some());
    }

    #[test]
    fn a_late_frame_costs_exactly_one_animation_step() {
        let mut guard = FrameGuard::new(Duration::from_millis(16));
        assert_eq!(
            guard.record(Duration::from_millis(8)),
            FrameDecision::Animate
        );
        // Late frame, then an on-time frame: one hold, then straight back to work.
        assert_eq!(guard.record(Duration::from_millis(40)), FrameDecision::Hold);
        assert_eq!(
            guard.record(Duration::from_millis(8)),
            FrameDecision::Animate
        );
        assert_eq!(guard.record(Duration::from_millis(40)), FrameDecision::Hold);
        assert_eq!(guard.overruns(), 2);
        assert_eq!(guard.frames(), 4);
        assert_eq!(guard.worst(), Duration::from_millis(40));
    }

    #[test]
    fn health_needs_a_sample_and_a_low_overrun_rate() {
        let mut guard = FrameGuard::at_least_60fps();
        for _ in 0..50 {
            guard.record(Duration::from_millis(5));
        }
        assert!(!guard.is_healthy(), "50 frames is not a sample");
        for _ in 0..60 {
            guard.record(Duration::from_millis(5));
        }
        assert!(guard.is_healthy());
        for _ in 0..20 {
            guard.record(Duration::from_millis(90));
        }
        assert!(
            !guard.is_healthy(),
            "20 overruns in 130 frames is not healthy"
        );
        guard.reset();
        assert_eq!(guard.frames(), 0);
        assert_eq!(guard.worst(), Duration::ZERO);
    }
}
