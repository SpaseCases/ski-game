// Every tunable number lives here. Adjust values before rewriting logic.
// The object is mutable on purpose: the tuning panel edits it live. The sim
// doesn't read it directly: it reads sim/tuning.ts's TUNING, these numbers
// times the ski's and the cheats' multipliers (the `cheats` block below).

export const CONFIG = {
  sim: {
    /** Fixed simulation rate (steps per second). */
    stepHz: 120,
    /** Longest frame (seconds) fed to the accumulator; stops a spiral after a stall or tab switch. */
    maxFrameTime: 0.25,
    /** Game speed: the share of real time fed to the simulation (and everything else that moves by time). */
    timeScale: 1,
  },

  skier: {
    /** m/s². Above real gravity so the slope pulls hard and airs feel snappy. */
    gravity: 12,
    /** Kinetic friction coefficient along the skis. */
    skiFriction: 0.035,
    /** Quadratic air drag (per meter) standing up and fully crouched. */
    dragStand: 0.0055,
    dragCrouch: 0.002,
    /** Quadratic air drag (per meter) in the air. */
    dragAir: 0.004,

    /**
     * Sideways acceleration the edges can turn into a carve, as a multiple of
     * the snow's push back (normal load). Also caps how fast the skis turn at
     * speed, so a held turn carves instead of skidding out.
     */
    grip: 2.0,
    /** Fraction of the sideways speed turned into a carve that is lost (carving costs a little speed). */
    carveFriction: 0.08,
    /** Slip angle (radians) between skis and travel where carving has faded out and the skis just skid. Full grip below half of it. */
    carveSlipMax: 0.45,
    /** Friction coefficient of skis scraping sideways (skids, hockey stops). */
    skidFriction: 0.75,
    /** How much sideways pull from the slope the edges hold before slipping, as a multiple of normal load. */
    edgeHold: 0.9,
    /**
     * Riding switch (backwards), grip and edgeHold are multiplied by these:
     * 1 here, so switch rides like forwards; a ski can lower them (see
     * `skis`). They take full effect once the skis slide backwards at
     * switchSpeed m/s, fading in from 0, so a hockey stop isn't switch.
     */
    switchGrip: 1,
    switchEdgeHold: 1,
    switchSpeed: 3,
    /**
     * Inverted switch steering (milestone 29, a Settings option): riding
     * counts as switch once the skis slide backwards faster than this (m/s),
     * and as forwards again once they slide forwards this fast; in between
     * (slow, sideways, a hockey stop) it stays as it was.
     */
    switchSteerSpeed: 1,
    /**
     * A snowboard's two edges (milestone 22; only a board reads these): grip
     * and edgeHold are multiplied by toeEdge on the toe side and heelEdge on
     * the heel side. 1 here; the board's block (`boards`) sets them.
     */
    toeEdge: 1,
    heelEdge: 1,

    /** Ski turn rate (rad/s) when stopped and at turnSpeedRef or faster. */
    turnRateSlow: 2.3,
    turnRateFast: 1.25,
    /** Speed (m/s) where the turn rate reaches turnRateFast. */
    turnSpeedRef: 20,
    /** How quickly the turn rate reaches its target (rad/s²). */
    turnResponse: 10,

    /** Extra deceleration (m/s²) at full brake. */
    brakeDecel: 9.5,
    /** Seconds to reach full brake. */
    brakeRampTime: 0.12,

    /** Speed (m/s) one pole push adds from a standstill; it shrinks to zero at poleMaxSpeed. */
    polePushSpeed: 3.1,
    poleMaxSpeed: 8.5,
    /** Seconds from the start of a push until the poles bite, then how long the push force lasts. */
    polePlantTime: 0.1,
    polePushTime: 0.5,
    /** Seconds per push cycle while Shift is held (also the length of the push animation). */
    polePushInterval: 0.73,

    /** Seconds to reach full crouch, and to stand back up. */
    crouchTime: 0.22,
    /** Above this speed (m/s) holding the pole key tucks (a full crouch's low drag) instead of poling. */
    tuckSpeed: 8,
    standTime: 0.1,
    /** Pop speed (m/s, along the snow normal) from no crouch and from full crouch. */
    popMin: 3.2,
    popMax: 5.5,
    /** Seconds after leaving the snow that a pop still works (helps time it at a lip). */
    popCoyoteTime: 0.12,

    /** Snow within this distance (m) under the skis still counts as riding, not flying. */
    groundTolerance: 0.04,
    /** Biggest lean into a turn (radians) and how fast lean follows (per second). */
    leanMax: 0.85,
    leanResponse: 8,
    /**
     * Snow curving up under the skis (a halfpipe transition, the bottom of a
     * dip) pushes on them harder than gravity alone. This share of that extra
     * push (m/s², capped at curveLoadMax) adds to the load the edges grip
     * with and friction works against; curveSmoothing (per second) evens it out.
     */
    curveLoad: 1,
    curveLoadMax: 60,
    curveSmoothing: 15,

    /**
     * Butters: on the snow, holding a nose grab key presses onto the ski tips
     * and a tail grab key onto the tails, easing in over butterBlendTime (s).
     * Pressed, ←/→ pivot the skis at butterSpinRate (rad/s, reached at
     * butterSpinResponse rad/s²) instead of carving. The edges grip only
     * butterGrip of usual, so the skier keeps sliding the way they were
     * going, and sliding sideways scrapes off only butterSkid of the usual
     * speed. Popping out of a press (an ollie off the tails, a nollie off the
     * tips) is butterPop times as strong; the pivot carries into the air like
     * a carving turn's (air.spinCarry).
     */
    butterBlendTime: 0.12,
    butterSpinRate: 4.5,
    butterSpinResponse: 25,
    butterGrip: 0.08,
    butterSkid: 0.25,
    butterPop: 1.1,
  },

  air: {
    /**
     * Height (m) of the body's center of mass above the feet. In the air the
     * skier rotates around it, so flips turn around the belly, not the boots.
     */
    comHeight: 0.85,
    /** Height (m) of the head above the feet; the head touching snow is a bail. */
    headHeight: 1.65,
    /** Rotation speeds (rad/s) while a key is held: spin (←/→), flip (↑/↓), Lincoln loop (Q/E). */
    spinRate: 6.5,
    flipRate: 5.5,
    lincolnRate: 5,
    /** How fast held keys build rotation, and how fast it dies after release (rad/s²). */
    rotateAccel: 24,
    rotateStop: 15,
    /** Share of the carving turn rate at takeoff that becomes spin. Untouched, it keeps spinning. */
    spinCarry: 1,
    /** Extra spin (rad/s) when a spin key is already held as the skis leave the snow. */
    spinPreload: 2.5,
    /**
     * How fast (per second) the skis' pitch follows the flight path, like an
     * arrow. Off a jump this brings the skis in line with a landing built for
     * that trajectory; flips add on top. 0 keeps the takeoff pitch all flight.
     */
    pathAlign: 2.2,
    /** Speeds (m/s) along the skis where path following starts and is full (none for a pop in place). */
    pathSpeedMin: 2,
    pathSpeedFull: 8,
    /**
     * Snow steeper than this (degrees) is a wall: riding up it and off the
     * top launches straight up, rotating in the wall's plane, so the skier
     * comes back down into the halfpipe (or a gully: the snow rounds off at
     * a gully's lip, so this sits a little under its steepest walls). The
     * skis' heading then follows the path along the wall instead of their pitch.
     */
    wallAngle: 44,
    /** How far (m) back inside the lip a wall air comes down. */
    wallDrift: 0.6,
    /** Share of a pop that a wall (or a halfpipe's transition) turns into speed straight up. */
    wallPop: 0.4,
    /** Fastest (m/s) a wall air launches upward; about 3.4 m above the lip. Faster is lost, which keeps pipe speed in check. */
    wallLaunchMax: 9,
    /**
     * A wall air that comes out over snow that isn't a wall (off the end of a
     * quarterpipe or wallride, or out over a deck) tips back toward that
     * snow at this rate (per second), so the skier comes down upright on it
     * instead of still leaning out at the wall's angle.
     */
    wallLevel: 3,
  },

  landing: {
    /** Biggest nose-up or nose-down angle (radians) between the skis and the snow that still lands. */
    pitchMax: 0.75,
    /**
     * Casing a deck or a knuckle: landing along your own flight path, with
     * the trick rotation (the body turned from where the flight carries it)
     * under caseTrickMax radians, lands up to casePitchMax radians nose down
     * or up, as a rough landing (the usual roughImpact speed loss).
     */
    caseTrickMax: 0.35,
    casePitchMax: 1,
    /** Biggest roll onto an edge (radians) that still lands; past it the edge catches. */
    rollMax: 1.15,
    /** Biggest angle (radians) between the skis and the direction of travel (or its reverse) that still lands. */
    sideMax: 1,
    /** Below this speed (m/s) along the snow, landing sideways is fine. */
    sideSpeed: 6,
    /** Airs shorter than this (seconds) skip the edge and sideways checks, so a skid over a small bump never catches. */
    edgeCheckAir: 0.3,
    /** Speed (m/s) into the snow that is too hard to absorb. */
    impactMax: 15,
    /** Powder (off the runs, on a map with `powder`) absorbs this many times harder a landing. */
    powderImpact: 1.4,
    /** Speed into the snow (m/s) that gives a full-depth absorb crouch, and how long it lasts (s). */
    squashImpact: 9,
    squashTime: 0.35,
    /**
     * Rough landings (casing a deck, coming up short on a knuckle): past
     * roughImpact m/s into the snow, each extra m/s loses roughLoss of the
     * speed along the snow, up to roughLossMax.
     */
    roughImpact: 7,
    roughLoss: 0.04,
    roughLossMax: 0.4,
  },

  /**
   * Airbags (milestone 17): a landing pad that takes any landing. Read
   * straight from here by the sim (no ski or cheat scales them).
   */
  airbag: {
    /** Share of the speed along the pad kept at touchdown; the rest sinks into it. */
    keep: 0.35,
    /** For `grip` s after touchdown the pad drags the skis at `drag` m/s², down to `crawl` m/s; then they slide on down it and off its end. */
    grip: 0.9,
    drag: 9,
    crawl: 2.5,
  },

  /**
   * The chairlift riders can take (milestone 17): a detachable lift, slow
   * through its stations and fast on the line. Read straight from here.
   */
  lift: {
    /** Cable speed (m/s) on the line and through the stations, and the distance (m) over which chairs speed up and slow down. */
    lineSpeed: 6,
    stationSpeed: 1.1,
    ramp: 18,
    /** Seconds between chairs. */
    interval: 7,
    /**
     * While the skier rides out on the line, the lift runs this many times
     * faster (every chair with it), easing in from boostFrom to boostFull m
     * out of a station, the change of pace smoothed over boostEase s.
     */
    rideBoost: 7,
    boostFrom: 14,
    boostFull: 90,
    boostEase: 0.6,
    /** The cable's height over the snow at a tower and over a station's floor, and its sag (m) midway between towers. */
    towerHeight: 11,
    stationCable: 3.25,
    sag: 1.3,
    /** Loading: within gateRadius m of the loading point and slower than gateSpeed m/s, the skier is drawn to it (at gatePull a second) to wait for the next chair. */
    gateRadius: 5,
    gateSpeed: 10,
    gatePull: 3.5,
    /** Unloading: off the chair round a half circle of this radius (m) at this speed (m/s), onto the snow facing back down the hill. */
    exitRadius: 5.5,
    exitSpeed: 5.5,
    /** Holding the confirm key this long (s) on the chair skips to the top. */
    skipHold: 0.6,
    /**
     * What's solid at each station of a lift riders take (milestone 30),
     * matching render/expressLift.ts station(): change both together. In the
     * station's own frame, `along` toward the other station and `out` to the
     * side away from the up cable. The housing over the wheel (`from` to `to`
     * along, `across` wide, from `above` m over the cable for `height` m:
     * riders ski in under it) and the operator's booth (centred `out` m to
     * the side and `along` m in, `across` by `length`, `height` m from the
     * station's floor).
     */
    housing: { from: -8, to: 9, across: 6.9, above: 0.55, height: 2.7 },
    booth: { out: 6.4, along: 1.5, across: 2.6, length: 3.2, height: 2.95 },
  },

  /**
   * Something box-shaped drawn (a lift station, a booth) is solid as a few
   * capsules side by side along its length, none wider than this radius (m),
   * so its corners stay within about 0.4 m of the drawn ones (milestone 30).
   */
  obstacleBox: { strip: 1 },

  /**
   * Avalanches (milestone 21, `sim/avalanche.ts`; a map's `avalanches`
   * zones, Freeride's steeps). Read straight from here, not TUNING.
   */
  avalanche: {
    /**
     * Odds that riding into a loaded zone (onto its snow) cracks it. One roll
     * a pass (milestone 30): riding on from a zone straight into one that
     * touches it doesn't roll again until the rider has left all their snow.
     */
    chance: 0.2,
    /** Seed of the rolls' random numbers (each map build starts from it). */
    seed: 2121,
    /** Seconds from the crack (line and sound) until the slab moves. */
    warning: 1,
    /**
     * Seconds after a release before the slope can slide again (a respawn
     * doesn't reset it). Since milestone 30 the zones touching it (their
     * snow or run-outs meet) wait as long too.
     */
    reload: 120,
    /**
     * Neighbouring fall lines further apart than this (m) aren't joined
     * (milestone 30): no zone snow, crack or front between them. Lanes start
     * LANE_ACROSS (8) m apart and spread where the slope splits.
     */
    laneSpread: 20,
    /**
     * The crack and the running front are draped on the drawn snow with a
     * point every this many m across (milestone 30), so they follow gullies
     * and ridges between lanes instead of floating over or sinking into them.
     */
    drape: 1.5,
    /** The crack breaks this far (m, down the fall line) above the rider, across this half-width (m) either side. */
    above: 25,
    halfWidth: 50,
    /** Time constant (s) the front's speed builds toward the zone's speed with. */
    build: 2,
    /** The moving snow behind the front (m, down the fall line) that catches; behind that it has slowed to debris. */
    body: 30,
    /** A rider in the air more than this (m) over the snow, plus the slab's depth, is passed under. */
    clearance: 1.2,
    /** Being caught: carried along at this share of the front's speed, easing in over carryEase s, and the fade to respawn waits this long (s). */
    carry: 0.75,
    carryEase: 0.35,
    respawnDelay: 3,
    /** The crack line stays drawn this long (s) after its release. */
    crackShow: 90,
    /**
     * How the crack line is drawn (render/avalancheView.ts). The crown is
     * the slab's broken edge standing up out of the snow: a lit wall
     * `height` m tall (times the slab's depth, at most `maxHeight`), its
     * foot `bury` m under the drawn snow so no gap ever opens under it
     * (between drape points, or where far snow is drawn coarser), and a
     * cap sloping back `back` m uphill into the snow. Under it the bed:
     * a strip `bed` m down the slope, a little greyer than the snow. Both
     * sit `lift` m over the snow and wander `jag` m up or down per lane so
     * the line reads broken. Before 2026-12-11 the crown was a flat, unlit
     * dark stripe painted on the snow, which read as a black break in the
     * terrain.
     */
    crown: { height: 0.55, maxHeight: 0.8, bury: 2, back: 1.5, bed: 3, lift: 0.06, jag: 0.6 },
  },

  rails: {
    /** Radius (m) of a round rail. */
    radius: 0.045,
    /**
     * Light magnet: skis coming down within this distance (m) of a rail's
     * line, or of a box's edge, lock onto it.
     */
    snapDistance: 0.35,
    /** How far (m) below the top the skis can already be in one step and still lock on. */
    catchDepth: 0.3,
    /** Biggest angle (radians) between the skis and straight or sideways that still locks on. Past it they slip off. */
    angleMax: 0.6,
    /** Biggest tilt (radians) of the body away from upright on the rail that still locks on. */
    tiltMax: 0.75,
    /** Sliding friction coefficient on a metal rail and on a box. */
    railFriction: 0.05,
    boxFriction: 0.09,
    /** Extra deceleration (m/s²) at full brake on a rail or box: ↓ drags the skis against it (it ramps in over skier.brakeRampTime). */
    brakeDecel: 6,
    /** Top speed (rad/s) ←/→ turns the skis on a rail, and how fast that speed builds and stops (rad/s²). */
    turnRate: 4,
    turnAccel: 30,
    /** Share of that turning speed that carries into a spin when leaving the rail mid-turn. */
    spinCarry: 0.5,
    /** Sideways speed (m/s) given when slipping off, so the skier falls clear of the rail. */
    slipSpeed: 1.2,
    /** Radius (m) of the body when bumping into rails and boxes. */
    bodyRadius: 0.25,
    /** Skis this far (m) below the top of a rail or box are hitting its side, not riding over it. */
    stepTolerance: 0.12,
    /** Speed (m/s) into the side of a rail or box (or a tree, a fence...) that crashes; slower bumps just stop. */
    crashSpeed: 5,
    /**
     * Riding onto a rail or box that starts at the snow: travel has to be at
     * least this lined up with it (cosine of the angle) to lock on.
     */
    mountAlign: 0.75,
    /** Snow this far (m) above a rail's top takes the skis off it; a top this far below the skis can't be ridden onto. */
    sinkDepth: 0.03,
    /**
     * 3D rails (a loop or a corkscrew, milestone 14): the skis can land on,
     * ride onto and bump into one only where its up is within about 25° of
     * straight up (this cosine). Round the rest of it they stay on while
     * what holds them round its bend (speed squared times its bend) is at
     * least gravity's pull off it, and let go into the air below that.
     */
    uprightCos: 0.9,
  },

  bail: {
    /** Friction coefficient of a tumbling body sliding on snow. */
    friction: 0.7,
    /** Share of speed along the snow lost in the crash impact. */
    impactLoss: 0.3,
    /** Rolling radius (m): tumble rate is speed divided by this, times tumbleScale. */
    rollRadius: 0.5,
    tumbleScale: 0.6,
    /** Height (m) of the tumbling body's center above the snow. */
    centerHeight: 0.5,
    /** Seconds after a crash before the screen fades and the skier respawns; then the fade time. */
    respawnDelay: 1.5,
    fadeTime: 0.3,
  },

  /**
   * Scoring (GAME_DESIGN.md, Scoring): tricks, grabs, rails and big airs
   * build a combo while its timer keeps getting topped up; when the timer
   * runs out on the snow the combo is banked (its points times its
   * multiplier), and a crash loses it. The timer runs on game time, so slow
   * motion slows it too. Angles here are degrees.
   */
  score: {
    /** Seconds on the combo timer after a new trick. */
    comboTime: 4,
    /** In the air the timer drains at this share of real speed, and can't run out there: it holds at airFloor s (or what was left, if less). On a rail it holds. */
    airDrain: 0.5,
    airFloor: 0.75,
    /**
     * Flow: carving hard at speed slows the drain by up to flowSlow (0..1)
     * and adds flowPoints per second to a live combo. Full flow from
     * flowLeanFull rad of edge angle and flowSpeedFull m/s; none below the
     * Min values. It never starts or refills a combo.
     */
    flowSlow: 0.6,
    flowPoints: 25,
    flowLeanMin: 0.25,
    flowLeanFull: 0.6,
    flowSpeedMin: 8,
    flowSpeedFull: 16,
    /** A small air with no trick adds this many points per second of air to a live combo (flow, no refill). */
    smallAirPoints: 40,
    /** An air this long (s) with no trick still counts as a jump ("Air"): it scores and refills the timer but adds no multiplier. Longer than a full pop on the flat (~0.9 s). */
    jumpAir: 1.2,
    /** Points per second of air on a trick or a jump. */
    airPoints: 50,
    /**
     * Points per 180° of spin; a cork (spinning with corkMin° or more
     * off-axis, tipped mostly by a flip) adds corkBonus of that, and a flat
     * spin (tipped mostly by a Lincoln loop) adds flatBonus.
     */
    spinPoints: 150,
    corkBonus: 0.5,
    flatBonus: 0.5,
    corkMin: 50,
    /**
     * Turning back this many degrees against a spin, flip, Lincoln loop or
     * butter pivot starts a new run the other way ("360 · reverse 180"). Each
     * run counts its own whole 180s (360s for flips); only the run still
     * going at the landing gets the spinShort / flipShort grace.
     */
    reverseMin: 30,
    /** Points per full flip and per full Lincoln loop. */
    flipPoints: 400,
    lincolnPoints: 400,
    /** How far short (degrees) of a 180 a spin, and of 360 a flip or Lincoln loop, still counts. Onto or off a rail spins count in 90s, half as short. */
    spinShort: 45,
    flipShort: 90,
    /** Spinning onto or off a rail counts from this many degrees (the 90 to land sideways is the slide itself). */
    railSpinMin: 180,
    /** A grab held at least grabMin s scores grabPoints, plus grabHoldPoints per second held, up to grabHoldMax s. */
    grabMin: 0.2,
    grabPoints: 100,
    grabHoldPoints: 100,
    grabHoldMax: 2,
    /**
     * Rails and boxes: points per meter slid (from railMin m, up to railMax m:
     * past that a slide keeps the combo alive but scores no more, so the
     * Park's top-to-bottom rail isn't worth more than every trick), times
     * railSideways sliding sideways and railSwitch riding them switch.
     */
    railMin: 1,
    railMax: 40,
    railPoints: 30,
    railSideways: 1.5,
    railSwitch: 1.25,
    /**
     * Wallrides (milestone 16): riding a wallride's wooden face steeper than
     * wallrideAngle degrees scores "Wallride" at wallridePoints per meter
     * (from wallrideMin m, up to wallrideMax m), when the skis leave it.
     */
    wallrideAngle: 25,
    wallrideMin: 2,
    wallrideMax: 30,
    wallridePoints: 30,
    /**
     * Butters (pressing the tips or tails on the snow, butterAmount past
     * butterMin): a pivot scores butterSpinPoints per 180° turned (counted
     * like a spin, spinShort short), plus butterPressPoints per second
     * pressed up to butterPressMax s. A press with no pivot counts from
     * butterPressMin s. Popping out of a press is an ollie (tails) or a
     * nollie (tips): the air's trick is named after it and adds ollieBonus.
     * One butter scores at most butterPointsMax (spin on as long as you like:
     * the name keeps counting, the points stop), and only the first
     * butterComboMax butters in a combo count; past that a butter scores
     * nothing, adds no multiplier and doesn't top up the timer (2026-12-08:
     * holding a tail butter and spinning forever was worth any score).
     */
    butterMin: 0.5,
    butterSpinPoints: 75,
    butterPressPoints: 50,
    butterPressMax: 3,
    butterPressMin: 0.6,
    butterPointsMax: 4000,
    butterComboMax: 10,
    ollieBonus: 0.25,
    /**
     * Gaps, each a trick of its own: an open gap jump cleared from its
     * takeoff to past its knuckle (gapPoints; a map's named gaps carry their
     * own points), an air from one rail onto another (transferPoints) and an
     * air over a fence (hopPoints).
     */
    gapPoints: 250,
    transferPoints: 200,
    hopPoints: 100,
    /**
     * Going all the way round a 3D rail (milestone 14): its up turned at
     * least loopTurn degrees while sliding it scores "Loop" or "Corkscrew",
     * a trick of its own on top of the slide (like a gap).
     */
    loopPoints: 500,
    corkscrewPoints: 600,
    loopTurn: 330,
    /** Landings: clean adds cleanBonus of the trick's points; sketchy scores sketchyScale of them and adds no multiplier. Taking off or landing switch adds switchBonus each. */
    cleanBonus: 0.25,
    sketchyScale: 0.5,
    switchBonus: 0.25,
    /** Sketchy: past these shares of the landing limits (CONFIG.landing: pitchMax, rollMax, sideMax, impactMax). */
    sketchyPitch: 0.75,
    sketchyRoll: 0.5,
    sketchySide: 0.5,
    sketchyImpact: 0.9,
    /**
     * Each repeat of a trick in one combo scores and adds to the multiplier
     * repeatScale times what the time before did (a new trick adds 1 to the
     * multiplier; a gain under multGainMin adds nothing), and tops the timer
     * up to repeatRefill times the time before (so spamming one trick on the
     * flat can't keep a combo alive). The multiplier stops at multMax.
     */
    repeatScale: 0.5,
    repeatRefill: 0.75,
    multGainMin: 0.25,
    multMax: 10,
    /** HUD (real time): seconds a trick line stays up, and a banked or lost combo; the timer bar warns with this many seconds (game time) left. */
    hudTrickTime: 2.6,
    hudBankTime: 2.6,
    hudTimerLow: 1,
  },

  checkpoints: {
    /** Seconds R must be held to go back to the top. */
    holdToTop: 1,
    /** Seconds R is held before the "back to top" progress bar appears (a tap never shows it). */
    holdHintDelay: 0.2,
    /** Seconds a checkpoint toast stays on screen. */
    toastTime: 1.6,
    /** Flag pole height (m), and the pennant's length and drop. */
    poleHeight: 3.2,
    pennantLength: 1.5,
    pennantDrop: 1,
    /** Height (m) of the finish banner's bottom edge, and its depth. */
    finishHeight: 4.2,
    finishBanner: 1.2,
  },

  /** One-time tips on the HUD (ui/hints.ts). */
  tips: {
    /** Seconds of riding in the chase camera (real time, not counting menus or crashes) before the first-person tip shows. */
    firstPersonAfter: 12,
    /** Seconds the first-person tip stays up (it shows once, ever, per browser). */
    firstPersonTime: 7,
  },

  slalom: {
    /** Pole height (m) above the snow. */
    poleHeight: 1.8,
    /**
     * A pole closer than this (m) to the skier's knees, hips or chest (leaning
     * into the turn as drawn) is knocked aside: the body's half width with arms.
     */
    clipReach: 0.45,
    /**
     * A pole that far off the line the body travels along that it's within
     * the last grazeWidth (m) of clipReach is only brushed: a small flick, no
     * speed lost. Squarer hits cost more, up to clipSlow and clipPush.
     */
    grazeWidth: 0.2,
    /** Bend speed (rad/s) a square knock gives per m/s of the skier's speed (a quarter of it for a brush). */
    kick: 0.6,
    /** A square knock costs the skier this much speed (m/s) and pushes them this fast (m/s) away from the pole. */
    clipSlow: 1,
    clipPush: 0.8,
    /** How a bent pole springs back (per second², per second), and the most it bends (radians). */
    stiffness: 60,
    damping: 5,
    maxBend: 1.3,
  },

  /**
   * Giant slalom gates: each side is a panel strung between two poles (as
   * tall as a slalom pole). Both poles are hinged at the snow, so the panel
   * tips over forward or back as one, heavier than a single pole: it springs
   * back slower, and running into it costs more speed.
   */
  giantSlalom: {
    /** Panel width between its poles, and the heights (m above the snow) of its bottom and top edges. */
    panelWidth: 0.75,
    panelBottom: 0.95,
    panelTop: 1.5,
    /** A panel closer than this (m) to the skier's knees, hips or chest is knocked over. */
    clipReach: 0.42,
    /** Catching an end pole this close (m) to the edge of the reach only brushes it (see slalom.grazeWidth). */
    grazeWidth: 0.17,
    /** Tip speed (rad/s) a square knock gives per m/s of the skier's speed. */
    kick: 0.45,
    /** A square knock costs the skier this much speed (m/s) and pushes them this fast (m/s) off the panel's end. */
    clipSlow: 1.6,
    clipPush: 0.6,
    stiffness: 40,
    damping: 6,
    maxBend: 1.15,
  },

  quality: {
    /**
     * Share of scenery decoration (trees and rocks off the course) drawn by
     * each preset. Solid decoration is always drawn.
     */
    decorDensity: { low: 0.25, medium: 0.7, high: 1 },
    /**
     * How far (m) each preset sees (the fog's end and the camera's far
     * plane), and where its fog starts. Ground past about 330 m is drawn
     * coarser (see render/terrainMesh.ts).
     */
    viewDistance: { low: 200, medium: 450, high: 800 },
    fogStart: { low: 55, medium: 160, high: 320 },
    /**
     * Where the haze is complete (m). Past the far plane the mountain carries
     * on as a coarse lit stand-in, fading by the same haze (see
     * render/backdrop.ts); Low's haze ends at its far plane, a wall of fog.
     */
    hazeEnd: { low: 200, medium: 3200, high: 6000 },
    /** Trees farther than this (m) are drawn as simple stand-ins, when the view reaches that far. */
    treeDetail: 220,
    /**
     * Most pixels drawn per CSS pixel: the screen's own ratio, capped here.
     * Under 1 is a render scale: Low draws 0.75 of the canvas's CSS pixels
     * each way (about 56% of the pixels) and the browser stretches it to
     * fit, so the GPU fills far fewer pixels; the HUD and menus are page
     * elements, so they stay sharp (the optimization pass, Dec 2026, at
     * Case's ask for a much leaner Low on the school Chromebooks). Medium
     * and High draw at least 1.
     */
    pixelRatio: { low: 0.75, medium: 1.5, high: 2 },
    /**
     * Phones (milestone 36): a touch screen whose short side is under
     * `shortSide` CSS px draws at most `pixelRatio` pixels per CSS pixel on
     * any preset (their screens are 2× to 3×, costly to fill). Tablets,
     * Chromebooks and desktops are unchanged.
     */
    phone: { pixelRatio: 1.5, shortSide: 500 },
    /** Smooth edges (MSAA). It can only be chosen when the WebGL context is made, so a change takes effect from the next start. */
    antialias: { low: false, medium: false, high: true },
    /**
     * Auto (render/autoQuality.ts; it climbs since milestone 29): the first
     * visit starts on rung 0 (Low), later ones where the last settled
     * (settings.autoLevel). While riding it steps up a rung after
     * `upWindows` clean windows, and back down if the try falls behind (and
     * then doesn't try that rung again this visit). Each rung, bottom up:
     * the preset for the view (distance, fog and haze), the preset for the
     * detail (decoration and the snow effects' budget), and a pixel ratio
     * cap. Rungs that draw the same as the one below on a screen (a ratio
     * over the screen's own) are skipped there. The top is High's view and
     * detail without smooth edges (antialias is chosen when the WebGL
     * context is made, so it can't come on mid-visit).
     */
    auto: {
      rungs: [
        { view: 'low', detail: 'low', pixelRatio: 0.75 },
        { view: 'low', detail: 'low', pixelRatio: 1 },
        { view: 'low', detail: 'medium', pixelRatio: 1 },
        { view: 'medium', detail: 'medium', pixelRatio: 1 },
        { view: 'medium', detail: 'medium', pixelRatio: 1.5 },
        { view: 'high', detail: 'high', pixelRatio: 1.5 },
        { view: 'high', detail: 'high', pixelRatio: 2 },
      ] as readonly { view: 'low' | 'medium' | 'high'; detail: 'low' | 'medium' | 'high'; pixelRatio: number }[],
      /** A frame misses 60 fps when it takes longer than this (ms; a little slack over 16.7). */
      budgetMs: 20,
      /** Seconds of riding judged at a time, and the share of those frames that must miss for a step down. */
      window: 3,
      missShare: 0.5,
      /** A window with at most this share of frames missing is clean; this many clean windows in a row step up a rung. */
      upShare: 0.02,
      upWindows: 2,
      /** The first window after a step up (or on a remembered rung above Low) steps back down if more than this share of its frames miss. */
      probeShare: 0.1,
      /** Seconds not judged after a step, a map load, a respawn or a menu, while things settle. */
      settle: 2,
    },
  },

  camera: {
    /** Distance behind and height above the skier, slow and at speedForFar. */
    distNear: 4.4,
    distFar: 6.4,
    heightNear: 2.35,
    heightFar: 4.85,
    /** m/s where the camera reaches its far distance. */
    speedForFar: 25,
    /** Aim point: height above the feet and distance ahead along travel. */
    lookHeight: 1.1,
    lookAhead: 2.5,
    /** Below travelMinSpeed the camera faces where the skis point; above travelFullSpeed it follows travel. */
    travelMinSpeed: 0.8,
    travelFullSpeed: 3,
    /** How fast (per second) the camera swings to its target heading. */
    yawSmoothing: 4.5,
    /** How fast (per second) the camera follows the skier's height on the snow and in the air. */
    heightSmoothingGround: 10,
    heightSmoothingAir: 3,
    /** Minimum gap (m) between camera and snow. */
    clearance: 0.7,
    /**
     * On a slope the snow behind the skier rises toward the camera. This
     * share of that rise (m, up to slopeLiftMax) lifts the camera, so in the
     * steeps it still looks down at the skier and the slope below instead of
     * up at them. Smoothed at heightSmoothingGround.
     */
    slopeLift: 0.9,
    slopeLiftMax: 7,
    /** Mouse-drag orbit: radians turned per pixel dragged. */
    orbitSensitivity: 0.006,
    /** Extra tilt the drag can add (radians, below and above the normal view). */
    orbitPitchMin: -0.5,
    orbitPitchMax: 0.85,
    /**
     * After letting go, once the skier is faster than orbitHoldSpeed (m/s),
     * the camera waits orbitReturnDelay seconds and then swings back behind
     * at orbitReturnRate per second. Slower than that, the view stays put.
     */
    orbitHoldSpeed: 2,
    orbitReturnDelay: 1,
    orbitReturnRate: 2,
    /**
     * On a 3D rail (a loop or a corkscrew) the camera rolls with it: it sits
     * behind along the travel with its up following the rail's, turning at
     * rollRate per second. It eases into that view, and back out to the
     * level chase view after leaving the rail, over rollBlend seconds.
     */
    rollRate: 9,
    rollBlend: 0.5,
    /**
     * First person (milestone 18, the camera key). The eye is the rig's own:
     * at the goggles, wherever the pose puts the head. On the snow and on
     * rails it looks along the travel (blended toward where the skis point
     * below travelFullSpeed, like the chase heading), firstLookDown radians
     * below it, turning toward that at firstTurnRate per second. In the air
     * it is head-locked (the view turns exactly as the head turns since
     * takeoff) or, with Settings' "Level", looks along the flight path with
     * the horizon held level (pitch kept within firstAirPitchMin..Max).
     */
    firstFov: 70,
    firstLookDown: 0.2,
    firstTurnRate: 9,
    firstAirPitchMin: -0.8,
    firstAirPitchMax: 0.3,
    /**
     * Milestone 28. Head-locked in the air, the look over the shoulder that
     * riding switch needs unwinds (or winds up, normal to switch) at
     * firstStanceRate per second once the body spins slower than
     * firstSpinHold (rad/s), so a 180 lands looking down the hill and a 360
     * never turns the view away. (On the snow, slow, the view leans toward
     * the end of the skis nearer where it looks: the tips, or the tails
     * riding switch.)
     */
    firstStanceRate: 7,
    firstSpinHold: 1.5,
    /** Share of the body's turn lean the view rolls with on the snow, eased at firstLeanRate per second. */
    firstLeanShare: 0.33,
    firstLeanRate: 8,
    /**
     * Bob on the snow: firstBob meters up and down at full speed (from
     * firstBobSpeed m/s), firstBobRate radians of its wave per meter ridden.
     * The rig's own head already dips on landings and in a crouch.
     */
    firstBob: 0.014,
    firstBobSpeed: 14,
    firstBobRate: 1.9,
    /** Lowest the eye goes over the drawn snow (m). */
    firstClearance: 0.3,
    /**
     * Holding a grab or style move in the air, the view looks from the head
     * down the body at the skis, their tips (the board's nose) at the top of
     * the screen, and turns with the body through flips and corks (milestone
     * 28; before, it panned straight down at the snow), showing only the
     * mittens, poles, boots and skis, easing in and out at firstGrabRate per
     * second.
     */
    firstGrabRate: 6,
    /** Drag to look: how far (radians) up and down, and either way round. */
    firstLookPitchMin: -1.1,
    firstLookPitchMax: 0.9,
    firstLookYawMax: 2.6,
    /** Seconds to ease between the chase camera and first person (a switch, a crash, a respawn snaps). */
    firstBlend: 0.45,
    /** The head is hidden once the camera is this close (m) to the eye, so it never pops out of view mid-blend. */
    firstHideRange: 0.5,
  },

  render: {
    fov: 60,
    near: 0.1,
    /** Fog start and end distance in meters before a quality preset applies its own (see quality.viewDistance). The camera far plane follows fogFar. */
    fogNear: 70,
    fogFar: 240,
    /** Radians the skis swing sideways for a hockey stop at full brake. */
    brakeTwist: 1.2,
    /** Share of that swing the upper body turns back to keep facing down the hill. */
    brakeCounter: 0.4,
    /** Lean (radians) away from the skid, and how far toward a crouch the skier sinks, at full brake. */
    brakeLean: 0.3,
    brakeSink: 0.35,
    /** Speeds (m/s) where holding ↑ shifts from the pop crouch into a speed tuck. */
    tuckSpeedMin: 7,
    tuckSpeedFull: 12,
    /** How fast (per second) the skier tilts to match the snow, and eases out of a jump in orientation (takeoff, landing, crash). */
    tiltSmoothing: 10,
    /**
     * Turning comes from the knees and hips, not a stiff lean from the boots.
     * leanBodyShare is the part of the sim's turn lean that tilts the whole
     * body; the rest drives the knees and hips into the turn while the skis
     * roll onto their edges by the full lean.
     */
    leanBodyShare: 0.5,
    /** Share of that knee-and-hip angulation kept in a full crouch or tuck; the rest tilts the whole body. */
    crouchAngulation: 0.25,
    /** Hips move into the turn (m per radian of knee-and-hip lean); knees point into it this hard. */
    hipShift: 0.3,
    kneeDrive: 1.1,
    /** Hips sink in a turn (m per radian of lean). */
    turnSink: 0.1,
    /** Upper body turns to face down the hill in a turn (radians per radian of lean). */
    turnCounter: 0.25,
    /** Seconds to reach or let go of a grab. */
    grabBlendTime: 0.12,
    /** How far toward a crouch the body sits in the air, and the extra tuck at full rotation speed. */
    airCrouch: 0.3,
    spinTuck: 0.4,
    /** Seconds to blend into the crash tumble. */
    bailBlendTime: 0.2,
    /** How far toward a crouch the skier sits while sliding a rail or box, and seconds to blend in and out. */
    railCrouch: 0.35,
    railBlendTime: 0.1,
    /** Thickness (m) of the posts under a rail. */
    railPostWidth: 0.07,
    /**
     * A 3D rail's frames (milestone 14): where it turns upside down it hangs
     * from a beam on two posts, this far (m) out beside the widest part of
     * the rail near there, so the rider passes between them; the frame's
     * beams and posts are this thick.
     */
    railFrameClearance: 1.2,
    railFrameWidth: 0.16,
    /**
     * The snow is built in chunks round the camera (render/terrainMesh.ts):
     * at most `chunksPerFrame` a frame while riding. After a jump to a new
     * spot (a respawn, back to the top) every chunk within `snapRange` m is
     * built at once and the rest follow a few a frame, so the jump costs one
     * short frame; past that range the fog (Low) or the coarse stand-in
     * mountain (Medium and High) covers them for those few frames.
     */
    terrain: { chunksPerFrame: 3, snapRange: 100 },
  },

  /**
   * Snow effects (render/snowFx.ts): spray, ski tracks, landing puffs, crash
   * bursts, rail sparks, powder clouds and snow blowing off ridges. Rates are
   * particles per second at full strength; sizes are radii in meters.
   */
  snowFx: {
    /** Most particles alive at once, per preset; the oldest give way to new ones. */
    particles: { low: 220, medium: 700, high: 1200 },
    /** Share of every emission rate each preset spawns, so a small pool isn't simply overrun. */
    rate: { low: 0.4, medium: 0.8, high: 1 },
    /** Points kept per ski track, and seconds a track takes to fade, per preset. */
    trackPoints: { low: 48, medium: 150, high: 280 },
    trackLife: { low: 5, medium: 14, high: 28 },
    /** Ridge snow is blown only from emitters this close (m) to the camera. */
    ridgeRange: { low: 60, medium: 150, high: 210 },
    /** Meters between track points. */
    trackSpacing: 0.6,
    /** Width (m) and opacity of a ski's track, the same in powder and on groomed snow. */
    trackWidth: 0.12,
    trackOpacity: 0.32,
    /** Length (m) of a ski, for the smear it leaves skidding sideways; the smear is lighter and no wider than smearMax. */
    skiLength: 1.6,
    smearOpacity: 0.6,
    smearMax: 1.3,
    /** Carving: spray starts at edgeMin radians of lean and speedMin m/s, full at edgeFull and speedFull. */
    carve: { edgeMin: 0.3, edgeFull: 0.8, speedMin: 5, speedFull: 16, rate: 320 },
    /** Braking or hockey stopping: a sheet of spray off the skis' leading edges, full at speedFull m/s. */
    brake: { speedMin: 2, speedFull: 12, rate: 480 },
    /** Spray particles: life (s), start and end size, how hard gravity pulls them (share of 1 g), and air drag (per s). */
    spray: { life: 0.6, size0: 0.025, size1: 0.085, gravity: 0.6, drag: 2.2 },
    /**
     * Powder (off the runs on maps with `powder`): spray grows bigger, lasts
     * longer, floats, and comes thicker; just riding fast kicks up a trail.
     * `puffs` is the share of it (and of powder landings and crashes) drawn
     * as soft see-through wisps that thin out, a cloud rather than clumps;
     * the rest are chunks of snow, `clumps` times the cloud's size.
     */
    powder: { size: 4, life: 2.2, gravity: 0.25, drag: 1.4, rate: 1.6, trailRate: 70, trailSpeed: 6, puffs: 0.8, clumps: 0.4 },
    /** A puff on landings harder than impactMin m/s into the snow, full at impactFull: up to `count` particles. */
    landing: { impactMin: 3, impactFull: 12, count: 70 },
    /** A burst on a crash, and a trail while the body tumbles along the snow (per m/s of speed). */
    crash: { count: 70, trailRate: 6 },
    /** Skating (poles off): a kick of `count` off the pushing ski as its edge bites, then `rate` a second while the push lasts. */
    skate: { count: 16, rate: 50 },
    /** Sparks off metal rails (not boxes or logs): full at speedFull m/s along the rail, and (1 + brake) times as many at full brake. */
    sparks: { speedMin: 1.5, speedFull: 10, rate: 150, life: 0.35, brake: 2 },
    /**
     * A running avalanche (M21): chunks of snow tumbling off its front and a
     * powder cloud billowing over it, both per meter of front a second (times
     * the preset's rate), only within `range` m of the camera; a puff along
     * the crack when it breaks (`crack` per meter).
     */
    avalanche: { chunks: 2.2, chunkSize: { min: 0.25, max: 0.7 }, chunkLife: 0.9, cloud: 0.6, cloudSize: { min: 1.6, max: 5.5 }, cloudLife: 2.6, crack: 0.5, range: 380 },
    /**
     * Snow blowing off ridges, wind lips and cornices (Freeride): an emitter
     * every `spacing` m along each, gusting; `rate` per emitter at the top
     * of a gust.
     */
    ridge: { spacing: 10, rate: 24, life: 2.4, size0: 0.08, size1: 0.36 },
    /** Which way the wind blows (XZ, normalized at use), and how fast (m/s) on a clear day. Wind lips blow toward their own lee. */
    wind: { x: 0.8, z: 0.6 },
    windSpeed: 5,
    /**
     * Falling snow (the weather's snowfall): flakes of its own, apart from
     * the particle pool, in a box round the camera (`box` m across, `height`
     * m tall, its middle `ahead` m in front) that they wrap round as the
     * camera moves. Flakes at full snowfall per preset; a flake's radius
     * (m), how fast it falls (m/s), and how far a gust sways it.
     */
    flakes: { low: 360, medium: 900, high: 1400 },
    flakeBox: 30,
    flakeHeight: 16,
    flakeAhead: 9,
    flakeSize: { min: 0.045, max: 0.075 },
    flakeFall: 1.6,
    flakeSway: 0.8,
  },

  light: {
    hemiIntensity: 1.9,
    sunIntensity: 2.6,
    /**
     * Direction the sunlight comes from (normalized at startup): high, from
     * the left and a little behind, so the chase camera sees the skier lit.
     */
    sunFrom: { x: -0.4, y: 1.2, z: 0.3 },
  },

  /**
   * Weather (picked on each map card and from pause; see render/weather.ts).
   * A map's own colors are its bluebird look: each weather mixes the map's
   * sky and fog toward its own `to` by `mix` (0 keeps the map's), unless the
   * map overrides them (MapDef.weather). Lights: the sun (the moon at night)
   * and the sky light's colors and strengths, `hemiSky` null meaning the
   * map's own sky color, which `hemiShift` then mixes toward its `to`.
   * `sunGlow`: how strongly the sun shows in the sky (see CONFIG.sun): its
   * disc, its glow, and the haze round it (0 to 1), and their color. `skyFull`: degrees over the horizon where the
   * sky reaches its full color (from the haze's at the horizon). `haze` scales each preset's fog start and haze end (Low's
   * fog never reaches past its far plane); `view` instead pulls every
   * preset's view in to `far` m, fogged from `fogStart`. `peaks` relights
   * the far ranges (multipliers on their sky light and sunlight). `fx`
   * drives the snow effects (render/snowFx.ts: snowfall is the share of the
   * flake budget falling). `glow` lights the jack-o'-lantern's face, `lamps`
   * switches on the light pools and lamp halos (see lights), `stars` the
   * moon and stars, and `fxTint` multiplies the color of blowing and
   * falling snow (drawn unlit) and the spray's own glow.
   */
  weather: {
    bluebird: {
      // A clear sky: deep blue down to a light blue haze at the horizon.
      sky: { to: '#1f6fd1', mix: 0.75 },
      skyFull: 9,
      fog: { to: '#b9d6f3', mix: 0.5 },
      // Warm golden-hour sunlight (milestone 8; was #fff6e8 × 2.6), a little
      // stronger so the snow keeps its brightness, and the sky light bluer so
      // the shade stays cool: lit snow reads cream, shade blue.
      sun: '#ffe2b8',
      sunIntensity: 2.95,
      hemiSky: null as string | null,
      hemiShift: { to: '#8fb4ff', mix: 0.3 },
      hemiGround: '#7d8796',
      hemiIntensity: 1.9,
      haze: { fogStart: 1, hazeEnd: 1 },
      view: null as { far: number; fogStart: number } | null,
      peaks: { light: '#ffffff', sun: '#ffe9c9' },
      sunGlow: { disc: 1, glow: 1, haze: 1, color: '#fff0d2' },
      fx: { snowfall: 0, ridgeSnow: 1, wind: 1, gust: 0.3 },
      fxTint: '#ffffff',
      glow: 0,
      /** How lit the lit windows and lamp globes look (milestone 16): 0 plain glass by day, 1 fully lit. */
      windows: 0,
      lamps: 0,
      stars: 0,
    },
    overcast: {
      skyFull: 32,
      sky: { to: '#aab4c0', mix: 0.85 },
      fog: { to: '#c8ced6', mix: 0.85 },
      sun: '#eef0f3',
      sunIntensity: 0.9,
      hemiSky: '#d9dee5' as string | null,
      hemiShift: { to: '#ffffff', mix: 0 },
      hemiGround: '#8e949d',
      hemiIntensity: 2.5,
      haze: { fogStart: 0.6, hazeEnd: 0.35 },
      view: null as { far: number; fogStart: number } | null,
      peaks: { light: '#c3c9d1', sun: '#3a3d42' },
      // A dim pale glow behind the cloud, no disc.
      sunGlow: { disc: 0, glow: 0.3, haze: 0.25, color: '#f3f5f8' },
      fx: { snowfall: 0, ridgeSnow: 1.4, wind: 1.4, gust: 0.4 },
      fxTint: '#e8ebef',
      glow: 0,
      windows: 0.5,
      lamps: 0,
      stars: 0,
    },
    blizzard: {
      skyFull: 32,
      sky: { to: '#adb4bd', mix: 1 },
      fog: { to: '#bfc5cc', mix: 1 },
      sun: '#eef1f5',
      sunIntensity: 0.9,
      hemiSky: '#d6dbe1' as string | null,
      hemiShift: { to: '#ffffff', mix: 0 },
      hemiGround: '#7d848e',
      hemiIntensity: 2,
      haze: { fogStart: 1, hazeEnd: 1 },
      view: { far: 115, fogStart: 12 } as { far: number; fogStart: number } | null,
      peaks: { light: '#c3c9d1', sun: '#3a3d42' },
      sunGlow: { disc: 0, glow: 0, haze: 0, color: '#ffffff' },
      fx: { snowfall: 1, ridgeSnow: 3, wind: 2.6, gust: 0.9 },
      fxTint: '#f2f4f7',
      glow: 0,
      windows: 0.6,
      lamps: 0,
      stars: 0,
    },
    night: {
      skyFull: 32,
      sky: { to: '#0a1430', mix: 1 },
      fog: { to: '#1a2848', mix: 1 },
      sun: '#9fb6ff',
      sunIntensity: 0.5,
      hemiSky: '#4d64a0' as string | null,
      hemiShift: { to: '#ffffff', mix: 0 },
      hemiGround: '#0d121c',
      hemiIntensity: 0.65,
      haze: { fogStart: 0.8, hazeEnd: 0.5 },
      view: null as { far: number; fogStart: number } | null,
      peaks: { light: '#2a3657', sun: '#56699c' },
      sunGlow: { disc: 0, glow: 0, haze: 0, color: '#ffffff' },
      fx: { snowfall: 0, ridgeSnow: 1, wind: 1, gust: 0.3 },
      fxTint: '#4a5878',
      glow: 1,
      windows: 1,
      lamps: 1,
      stars: 1,
    },
  },

  /**
   * The sun in the bluebird sky (render/backdrop.ts; how strongly it shows
   * in each weather is CONFIG.weather's `sunGlow`). It hangs low, where the
   * riding camera sees it on flats, in the air and behind the pause menu:
   * `left` degrees left of each map's start heading (negative: right) and
   * `up` degrees over the horizon (a map can set its own, MapDef.sky). The
   * sunlight on the snow still comes from CONFIG.light.sunFrom (high, from
   * the left and behind), so every map's shading stays as tuned; the sun
   * sits ahead-left so it's on the same side as the light. Its disc is
   * `size` degrees across in `color`; a soft additive glow (in the
   * weather's sunGlow color) reaches `glowReach` times the disc's radius,
   * at most `glowStrength`; and the sky brightens toward that color by up
   * to `hazeStrength` within `hazeReach` degrees of it.
   */
  sun: {
    left: 40,
    up: 10,
    size: 2.4,
    color: '#fffaf0',
    glowReach: 10,
    glowStrength: 0.6,
    hazeReach: 45,
    hazeStrength: 0.6,
  },

  /**
   * Night lights (render/lightPools.ts), all faked: pools of light added to
   * the snow and features' shading (no real lights), and soft halos round
   * the lamps. Each pool: `ahead` m out from the lamp the way it faces, of
   * `radius` m, lit from `height` m up, its color times `strength`.
   */
  lights: {
    /** The skier's headlamp: a pool `ahead` m in front of them on the snow, lit from their head. */
    headlamp: { ahead: 7, radius: 10, height: 1.7, color: '#e9f0ff', strength: 1.4 },
    floodlight: { ahead: 22, radius: 38, height: 14, color: '#fff0d8', strength: 2.2 },
    lightPole: { ahead: 4, radius: 16, height: 8, color: '#ffe9c8', strength: 1.6 },
    streetLamp: { ahead: 0, radius: 9, height: 4.6, color: '#ffc883', strength: 1.5 },
    /** Pools drawn at once, the headlamp's included (each costs the GPU a little per vertex). The shaders are built for `max`; `maxBy` caps each detail preset below it (Low draws the headlamp and the 4 nearest lamps). */
    max: 10,
    maxBy: { low: 5, medium: 10, high: 10 },
    /** Pools fade out between these distances (m) from the camera, so the nearest ones swap in unseen. */
    fadeStart: 260,
    fadeEnd: 340,
    /** Halo size (m across) round each floodlight head, light pole and street lamp, and their brightness. */
    haloSize: { floodlight: 2.4, lightPole: 2.2, streetLamp: 1.8 },
    haloStrength: 0.8,
    haloColor: '#ffe7c0',
    /**
     * The moon: where it hangs (degrees left of each map's start heading and
     * up from the horizon; a map can set its own, MapDef.sky), its size
     * (degrees across) and color, and how many stars.
     */
    moonAt: { left: 28.2, up: 17.5 },
    moonSize: 3,
    moonColor: '#eef2ff',
    stars: 900,
  },

  /**
   * Cheats (the Cheats screen): each one multiplies these numbers in their
   * blocks above while it's on. They combine freely, and No crashes (no
   * numbers) is a switch the sim reads. See sim/tuning.ts.
   */
  cheats: {
    /** Long floaty airs. */
    lowGravity: { skier: { gravity: 0.4 } },
    /**
     * A much higher top speed: less ski friction and air drag (riding and
     * flying), and a much stronger pole push: each push adds more speed, it
     * keeps helping up to a higher speed, and the pushes come quicker (plant,
     * stroke and the whole cycle all shorter). Gravity stays, so it still
     * works with Low gravity.
     */
    superFast: {
      skier: {
        skiFriction: 0.3,
        dragStand: 0.4,
        dragCrouch: 0.4,
        dragAir: 0.4,
        polePushSpeed: 2,
        poleMaxSpeed: 2.5,
        polePlantTime: 0.6,
        polePushTime: 0.6,
        polePushInterval: 0.6,
      },
    },
    /** Pops launch far higher. */
    moonJump: { skier: { popMin: 2.5, popMax: 2.5 } },
    /** The whole game runs slower, so tricks are easier to time. */
    slowMotion: { sim: { timeScale: 0.5 } },
    /** Spins, flips and Lincoln loops rotate faster, and reach their speed as quickly. */
    turboSpins: { air: { spinRate: 2, flipRate: 2, lincolnRate: 2, rotateAccel: 2 } },
  },

  /**
   * Skis (the Locker): the ski in use multiplies these numbers in their
   * blocks above, before any cheat (see sim/tuning.ts). The park ski's are
   * all 1, so it rides exactly as the maps were tuned for. Every ski is the
   * same length to the physics; only the model's looks differ.
   */
  skis: {
    park: {},
    /** Bigger drops and forgiving landings; slower spins, flips and Lincoln loops (a 720 still fits the 720 jumps). */
    big: {
      landing: { impactMax: 1.3, pitchMax: 1.35 },
      air: { spinRate: 0.85, flipRate: 0.85, lincolnRate: 0.85 },
    },
    /**
     * Holds an edge at speed, keeps speed through turns, turns sharper when
     * fast, and a higher top speed (less friction and drag); stiff landings,
     * slower spins, and twitchy riding switch: less grip and edge hold going
     * backwards, so it skids out and slips down the hill more easily.
     */
    carving: {
      skier: {
        grip: 1.3,
        carveFriction: 0.5,
        turnRateFast: 1.3,
        skiFriction: 0.8,
        dragStand: 0.9,
        dragCrouch: 0.9,
        dragAir: 0.9,
        switchGrip: 0.6,
        switchEdgeHold: 0.6,
      },
      landing: { impactMax: 0.85, pitchMax: 0.75 },
      air: { spinRate: 0.8, flipRate: 0.8, lincolnRate: 0.8 },
    },
  },

  /**
   * Carved skis (milestone 39): how far a custom ski slot's shape may go
   * from its plank (straight sides at the type's widest half width, square
   * ends, the type's length). Looks only: the stats stay the ski type's.
   */
  carve: {
    /** How much of each edge may be carved away, as a share of the plank's half width (0.4: down to 60%). */
    sideMax: 0.4,
    /** How far (m) the tip or the tail may be cut back, at any point across it (enough for a swallowtail or a long point). */
    endMax: 0.25,
    /**
     * The binding under the boot, in m from the boot's middle along the ski
     * toward the toe and the heel (the toe piece to the brake pads, with a
     * centimeter spare): a side can't be carved narrower than the ski type's
     * own outline here, and no rocker starts here.
     */
    bindingToe: 0.3,
    bindingHeel: 0.345,
    /** Each rocker's height may go up to this many times the type's taller stock rocker (Park 24, Big 26, Carving 11 cm). */
    rockerMax: 2,
    /** A rocker starts at least this far (m) from the end of the plank. */
    rockerEndGap: 0.05,
    /**
     * Camber (milestone 42): how high (m) the ski may arch under the binding,
     * or dip there (reverse camber), between where the rockers start. Real
     * skis arch 3 to 8 mm; the game shows up to 2 cm. Looks only, and pressed
     * flat on the snow: it shows in the air and in the ski editor.
     */
    camberMax: 0.02,
    /**
     * The most triangles (m42) one carved ski may cost: a shape busier than
     * this is drawn following its outline more loosely (a realistic carve,
     * round corners and notches included, stays under it; Big's swallowtail
     * is about 2,160, an uncarved Big ski 1,352).
     */
    triangleCap: 2600,
  },

  /**
   * Snowboards (milestone 22): like `skis`, the board multiplies these
   * numbers in their blocks above (before any cheat), in place of the ski's.
   * Three boards like the three skis (the Locker, part 2). The park
   * board's spins and flips are left alone so the Park's 720 jumps still
   * clear; the freeride and carving boards add the big-mountain and
   * carving skis' multipliers to the park board's (a 720 still fits).
   */
  boards: {
    /**
     * Carvy edges, skiddy flats: the toe edge grips and holds a little more
     * than a ski, the heel edge a little less (heel-side turns wash out
     * sooner); a sideways skid scrubs harder; pivots are quicker when slow;
     * a press grips a little more so a butter holds its line; a quick pop
     * (an ollie without much crouch) is a touch stronger. The full-crouch
     * pop stays the ski's: at ×1.05 it carried riders 5% further off the
     * parks' biggest jumps at 24 m/s (a new impact crash) and onto the hips'
     * landings sideways at 6 m/s, which the ski clears.
     */
    park: {
      skier: {
        toeEdge: 1.1,
        heelEdge: 0.9,
        skidFriction: 1.3,
        // Quicker pivots when slow: 1.2 sent face.ts's rider into a wall on Freeride's Rooftops run.
        turnRateSlow: 1.15,
        butterGrip: 1.5,
        popMin: 1.05,
      },
    },
    /** The park board's edges and pivots, with the big-mountain ski's drops and landings and slower spins. */
    freeride: {
      skier: { toeEdge: 1.1, heelEdge: 0.9, skidFriction: 1.3, turnRateSlow: 1.15, butterGrip: 1.5, popMin: 1.05 },
      landing: { impactMax: 1.3, pitchMax: 1.35 },
      air: { spinRate: 0.85, flipRate: 0.85, lincolnRate: 0.85 },
    },
    /** The park board's edges and pivots, with the carving ski's grip, speed, stiff landings, slower spins and twitchy fakie. */
    carving: {
      skier: {
        toeEdge: 1.1,
        heelEdge: 0.9,
        skidFriction: 1.3,
        turnRateSlow: 1.15,
        butterGrip: 1.5,
        popMin: 1.05,
        grip: 1.3,
        carveFriction: 0.5,
        turnRateFast: 1.3,
        skiFriction: 0.8,
        dragStand: 0.9,
        dragCrouch: 0.9,
        dragAir: 0.9,
        switchGrip: 0.6,
        switchEdgeHold: 0.6,
      },
      landing: { impactMax: 0.85, pitchMax: 0.75 },
      air: { spinRate: 0.8, flipRate: 0.8, lincolnRate: 0.8 },
    },
  },

  /** The Locker's live preview of the skier. */
  locker: {
    /** How fast it turns (rad/s). */
    turnRate: 0.45,
    /** Half the height and half the width (m) round the skier the camera keeps in view. */
    halfHeight: 1.2,
    halfWidth: 0.95,
    /** Camera height above the aim (m). */
    rise: 0.55,
    /** Where the title's stage camera stands (rad from straight in front; < 0 is the skier's right). */
    stageAngle: -0.35,
    /**
     * From pause, the circling camera pulls in toward the skier when a wall,
     * hut or tree stands between them: it stops `sightMargin` m short of it,
     * but never nearer the aim than `sightMin` m.
     */
    sightMargin: 0.25,
    sightMin: 0.8,
    /**
     * On the Skis tab the camera looks down at the skis: the aim's height
     * above the feet, half the length (m) kept in view, and how steeply it
     * looks down (radians).
     */
    skiAim: 0.1,
    skiHalfLength: 1.15,
    skiPitch: 0.9,
    /**
     * Turning the preview by hand (milestone 23, the user's ask): a drag
     * turns it `dragTurn` rad and tilts the view `dragTilt` rad a pixel,
     * the tilt kept within `tiltMin`..`tiltMax` of the framing's own (rad);
     * the wheel zooms by `zoomPerPixel` a pixel of scroll, between `zoomMin`
     * and `zoomMax` of the framed distance. `handResume` s after letting go
     * it turns by itself again, up to speed over `handEase` s.
     */
    dragTurn: 0.012,
    dragTilt: 0.008,
    tiltMin: -0.45,
    tiltMax: 0.9,
    zoomPerPixel: 0.0015,
    zoomMin: 0.35,
    zoomMax: 1.6,
    handResume: 3,
    handEase: 1,
    /** Stat bars: the park ski fills half; each 0.1 a ski's stat is over or under 1 moves the bar this share of 0.1. */
    statGain: 1.4,
  },

  /**
   * Sound (src/audio): every sound is made at startup with Web Audio, no
   * files. Gains are shares of full scale before the Settings sliders; the
   * riding sounds lead and the ambience sits well under them (the user's
   * pick: a quiet bed, about a quarter of the carve; the blizzard about half).
   * The sound rework (2026-11-30) took the carve and wind down and off their
   * shrill highs, and the weather and places down with them (0.3 of what
   * they were), so those shares still hold; the one-shots stayed.
   */
  audio: {
    /** A menu click asked for while the sound is still starting is played when it can be, if within this many seconds. */
    pendingClick: 0.5,
    /** Slider to gain: gain = slider ^ volumeCurve, so the slider sounds even along its length. */
    volumeCurve: 2,
    /** Time constant (s) the game sounds fade out with on pause (and back in on resume). */
    pauseFade: 0.04,
    /** Time constant (s) the continuous sounds follow their targets with. */
    smooth: 0.06,
    /** A continuous sound's target must move this share (or 0.001 of gain) before it's sent again. */
    epsilon: 0.01,
    /** Most one-shots playing at once; any more are dropped. */
    maxOneShots: 10,
    /** Seconds of each looped noise made at startup. */
    noiseSeconds: 2.5,
    /** Sample rate (Hz) the one-shots and the long ambient loops are made at (the loops have nothing high up). */
    shotRate: 44100,
    loopRate: 22050,
    /** How far (0..1) a sound off to one side pans toward that ear. */
    pan: 0.75,

    /** One-shots: gain at full strength, and the random spread of pitch each time it plays (±share). */
    shots: {
      pop: { gain: 0.5, spread: 0.08 },
      landSoft: { gain: 0.55, spread: 0.1 },
      landHard: { gain: 0.8, spread: 0.08 },
      bail: { gain: 0.55, spread: 0.06 },
      slabCrack: { gain: 0.75, spread: 0.05 },
      pole: { gain: 0.18, spread: 0.12 },
      skate: { gain: 0.3, spread: 0.1 },
      footPush: { gain: 0.32, spread: 0.1 },
      railMetal: { gain: 0.45, spread: 0.06 },
      railWood: { gain: 0.55, spread: 0.08 },
      cheer: { gain: 0.33, spread: 0.05 },
      jeer: { gain: 0.3, spread: 0.05 },
      liftCheer: { gain: 0.24, spread: 0.08 },
      liftJeer: { gain: 0.24, spread: 0.08 },
      bank: { gain: 0.22, spread: 0 },
      best: { gain: 0.28, spread: 0 },
      lost: { gain: 0.25, spread: 0 },
      click: { gain: 0.22, spread: 0.06 },
      tick: { gain: 0.05, spread: 0.04 },
    },
    /** The pop: strength from the crouch, at least `min` of full (an ollie or nollie pops at full). */
    pop: { min: 0.45 },
    /** Landings by impact (m/s into the snow): silent under `min`, soft up to `hard`, hard from there, full strength at `full`. */
    landing: { min: 1.2, hard: 7, full: 14 },
    /** Onto a rail or box: strength from the speed along it, full at `full` m/s. */
    railOn: { min: 0.35, full: 10 },

    /**
     * A snowboard (milestone 22) carves on one long edge instead of two
     * skis' edges, and stops on that edge too: the carve's and the brake's
     * gain and filter frequency are multiplied by these.
     */
    board: { carveGain: 1.1, carveFreq: 0.8, brakeGain: 1.15, brakeFreq: 0.85 },
    /**
     * Snow hiss (the snow noise, audio/riding.ts CARVE_VOICE): by speed
     * (m/s) and edge (lean, rad); low-pass from freqLow to freqHigh with
     * speed, brighter on edge. The sound rework (2026-11-30) took it well
     * down as heard (A-weighted) and off 2 to 3 kHz: it had been louder
     * than a hard landing.
     */
    carve: { gain: 0.12, speedMin: 1.5, speedFull: 24, edgeBase: 0.45, edgeMin: 0.15, edgeFull: 0.75, freqLow: 600, freqHigh: 1700, edgeFreq: 1.25, q: 0.5, powderGain: 0.85, powderFreq: 0.6 },
    /** Braking or a hockey stop: a gritty scrape by speed. */
    brake: { gain: 0.3, speedMin: 1, speedFull: 12, freqLow: 550, freqHigh: 1400, q: 1.1 },
    /** Tumbling and sliding in a crash, on the carve's voice. */
    slide: { gain: 0.38, speedFull: 14, freq: 900 },
    /**
     * Rushing air by speed: quieter on the snow (under the carve), fuller in
     * the air. A low-pass (Q `q`, a soft peak at the cutoff), so it's a
     * "whoo" and not a hiss; `gust` moves its gain (+-share) in slow waves
     * and `gustFreq` its cutoff with them; `tau` (s) is how smoothly it follows.
     */
    wind: { speedMin: 5, speedFull: 34, ground: 0.06, air: 0.16, freqLow: 280, freqHigh: 800, airFreq: 1.25, q: 1, gust: 0.25, gustFreq: 0.2, tau: 0.15 },
    /** Sliding a rail or box: metal rings, everything else (wood, stone, plastic) rumbles. Low-pass from freqLow to freqHigh by speed; braking adds grit. */
    rail: {
      speedMin: 0.5,
      speedFull: 12,
      brake: 0.7,
      metal: { gain: 0.32, freqLow: 2000, freqHigh: 9000 },
      other: { gain: 0.34, freqLow: 500, freqHigh: 2400 },
    },

    /**
     * Weather ambience: a low bed of noise (low-passed at `freq`) and a howl
     * (band-passed, Q `q`) that follows the snow effects' gusts: its gain
     * moves by `gustGain` and its pitch by `gustFreq` per unit of gust.
     * The sound rework (2026-11-30) took the beds and howls to 0.3 of what
     * they were, as the carve came down, so they keep sitting under it.
     */
    weather: {
      bluebird: { bed: 0.0018, bedFreq: 380, howl: 0.0024, howlFreq: 420, q: 1.2, gustGain: 1, gustFreq: 0.3 },
      overcast: { bed: 0.0099, bedFreq: 420, howl: 0.0159, howlFreq: 460, q: 2, gustGain: 1.2, gustFreq: 0.35 },
      blizzard: { bed: 0.0276, bedFreq: 340, howl: 0.042, howlFreq: 520, q: 5, gustGain: 1.6, gustFreq: 0.55 },
      night: { bed: 0.0063, bedFreq: 520, howl: 0.0012, howlFreq: 380, q: 1, gustGain: 0.6, gustFreq: 0.2 },
    },
    /** Seconds the ambience takes to cross-fade to another weather. */
    weatherFade: 0.8,

    /**
     * Places that sound: full gain within `near` m, gone past `far`. The
     * crowd is the spectators (`skier` props), louder the more stand near
     * (`full` of them within `far` is full); the town is the buildings; the
     * lift hum is loudest at the stations (`station` × near the cable).
     */
    crowd: { gain: 0.0165, near: 12, far: 110, full: 60, cell: 15 },
    town: { gain: 0.0192, near: 25, far: 150 },
    lift: { gain: 0.0126, near: 6, far: 80, station: 1.6, stationNear: 10, stationFar: 110 },
    /**
     * Reactions: spectators within `range` m cheer a clean landing (after at
     * least `minAir` s in the air) and jeer a crash; so do the riders on a
     * chairlift when it happens within `liftRange` m of its cable (seen from above).
     */
    cheer: { range: 70, minAir: 0.8, liftRange: 30 },
    /** Avalanches (M21): the crack heard out to crackFar m; the rumble of a running front, loudest within near m and gone past far, its low-pass opening up close. */
    avalanche: { crack: 1, crackFar: 700, rumble: 0.5, near: 20, far: 450, freqFar: 90, freqNear: 420 },
    /** Menus: a soft click when something is picked; focus moving ticks (this quiet) unless the mouse just clicked. */
    tickAfterPointer: 0.4,
  },

  debug: {
    /** Seconds between frame-rate readout updates. */
    fpsInterval: 0.5,
  },

  /**
   * Controllers (milestone 26, core/gamepad.ts and ui/padNav.ts): read once
   * a frame through the Gamepad API's standard mapping into the same actions
   * as the keyboard, so the sim never knows which pressed. Sticks are
   * digital, like the arrow keys: past `stickPress` a direction is held, and
   * it lets go under `stickRelease` (so a stick resting near the edge
   * doesn't flicker).
   */
  pad: {
    /** A stick direction is held past this (0..1 of the throw), and let go under `stickRelease`. */
    stickPress: 0.5,
    stickRelease: 0.4,
    /** The right stick's 8 grab directions: a direction held stays picked until the stick is this far (degrees) past the middle of the next one's 45° sector. */
    sectorKeep: 8,
    /** A trigger (LT, RT) is held past this, and let go under `triggerRelease`. */
    triggerPress: 0.5,
    triggerRelease: 0.35,
    /** Menus: a direction held repeats after `menuDelay` s, then every `menuRepeat` s. */
    menuDelay: 0.4,
    menuRepeat: 0.12,
    /** Menus: the right stick scrolls this many px a second at full throw (nothing under `stickRelease`). */
    scrollSpeed: 1100,
    /** The controller tester: B held this long (s) goes back (everything else, B included, just lights up). */
    testerBack: 1,
    /** Settings: listening for a new button gives up after this long (s) with no press. */
    listenTime: 8,
  },

  /**
   * The developer's powers (milestone 25): only with the dev unlock, run
   * from a lazy chunk nobody else fetches. Read straight from CONFIG.
   */
  dev: {
    flight: {
      /** Speed flown on its own (m/s), held with the pole key (fast), and how quickly speed changes (m/s²). */
      cruise: 15,
      fast: 45,
      accel: 18,
      /** Hovering (Space): how quickly the flight slows to a stop (m/s²). */
      hoverBrake: 30,
      /** Turning with ← → (rad/s). */
      turnRate: 1.6,
      /** Climbing on ↑ and diving on ↓ (m/s), reached at `climbAccel` (m/s²). */
      climb: 9,
      dive: 30,
      climbAccel: 24,
      /** Milestone 35: ↓ with the pole key held dives at `fastDive` (m/s); speeding up downward goes at `diveAccel` (m/s²). */
      fastDive: 70,
      diveAccel: 60,
      /**
       * Diving drops mostly straight down (milestone 35): at full dive (and
       * faster) the speed across the ground eases to this share of what it
       * would be, slowing at `diveBrake` (m/s²); a gentler sink, part of the
       * way. The landing glide counts as a full dive.
       */
      diveForward: 0.2,
      diveBrake: 30,
      /** The lift off the snow at take-off (m/s up). */
      liftOff: 6,
      /** Feet kept at least this far over the snow while flying (m); and no higher than `ceiling` m over it. */
      clearance: 0.5,
      ceiling: 300,
      /**
       * Landing: the glide down to the snow (m/s down), and how much of the
       * speed across the ground it keeps on touching down. Milestone 35:
       * high up it sinks faster, `glideHigh` m/s more per meter over the snow,
       * up to `glideMax` m/s, easing to `glide` near it.
       */
      glide: 7,
      glideHigh: 0.3,
      glideMax: 45,
      landKeep: 1,
      /** How quickly the body turns to the flight's heading and pitch (1/s), and how far it pitches with a climb or dive (rad at full rate). */
      turnBody: 8,
      pitchMax: 0.35,
    },
    scope: {
      /** Zoom while aiming (times first person's field of view). */
      zoom: 4,
      /** Seconds to raise the scope to the eye, and to lower it. */
      raise: 0.22,
      /** Aiming with the arrows (rad/s), slower once zoomed in, and the pitch it stays within (rad). */
      aimRate: 0.5,
      /** Fine aiming with the pole key held (rad/s). */
      fineRate: 0.08,
      /**
       * The mouse (milestone 35): the aim follows it. At 1 the point under
       * the cursor stays under it (the scope's view per pixel); fine aim
       * scales it by fineRate / aimRate. Held within `edge` px of the
       * window's side, the aim keeps turning that way at `edgeRate` (rad/s).
       */
      mouse: 1,
      edge: 16,
      edgeRate: 0.35,
      /** Where the aim starts up and down (rad, 0 level): the camera's heading, a touch below the horizon. */
      startPitch: -0.03,
      pitchMin: -1.2,
      pitchMax: 1.0,
      /** Sway (rad): wandering while moving the aim or just raised, steadying over `steady` s held still; more at speed (rad per m/s). */
      sway: 0.006,
      steadySway: 0.0012,
      speedSway: 0.00012,
      steady: 1.0,
      /** How fast the sway wanders (Hz). */
      swayRate: 0.45,
      /** Recoil: the kick up (rad), and how quickly it settles (1/s). */
      kick: 0.05,
      settle: 5,
      /** Slower than this (m/s) on the snow when the aim begins, the rider is held where it stands until the aim ends (milestone 28). */
      pinSpeed: 0.5,
    },
    shot: {
      /** Seconds between shots (a bolt action), and how far a shot reaches (m). */
      reload: 1.1,
      range: 1500,
      /** The ray is marched over the snow in steps this long (m), then the crossing found by halving. */
      step: 0.5,
      /** A surface steeper than this (its normal's up, cos) or a wall the ray runs into is hard: sparks, not a puff. */
      hardCos: 0.6,
      /** Snow puff and sparks at the hit: how many, how fast they fly (m/s), and how long they last (s). */
      puff: 26,
      puffSpeed: 3.2,
      puffLife: 1.1,
      sparks: 18,
      sparkSpeed: 6,
      sparkLife: 0.35,
      /** Sizes (m): the puff's cloud from start to end, its chunks, a spark; past `sizeFrom` m away they grow with the distance, so far hits still show. */
      cloud0: 0.12,
      cloud1: 0.7,
      chunk: 0.025,
      spark: 0.02,
      sizeFrom: 40,
      /** The shot's loudness (0..1 of the game bus), and how quickly the echo comes back (s) and how loud (0..1). */
      gain: 0.7,
      echo: 0.55,
      echoGain: 0.35,
    },
    /**
     * Carrying it (render/devPowers.ts), in the model's own meters: x across, y
     * up from its base, z along it (muzzle toward -z). `eye` is where the eye
     * sits behind the scope, `grip` and `fore` the hands' holds, `back` where
     * its middle sits on the rider's back (chest space: +y up the spine, +z
     * behind), slung at `sling` rad across the back.
     */
    carry: {
      eye: [0, 0.222, 0.335],
      grip: [0, 0.07, 0.3],
      fore: [0, 0.13, -0.1],
      back: [0, 0.3, 0.17],
      sling: 0.75,
      /** Aiming seen from outside: the eye point this far in front of the head's middle (m), and lowered. */
      cheek: 0.1,
      cheekDrop: 0.02,
      /** First person: hidden on the back once the view is this far in (it's at the eye). */
      hideFirst: 0.3,
    },
  },
  /**
   * Multiplayer (milestone 27, the multiplayer chunk: src/multiplayer/). The
   * Worker's own limits (room size, message sizes and rates, chat) are in
   * src/online/mpRules.ts, which it shares.
   */
  mp: {
    /** Samples of the rider taken a second (render frames, from the drawn pose), and how many go in one message: 10 and 2 send 5 messages a second. */
    sampleRate: 10,
    samplesPerMessage: 2,
    /** With nothing to send (standing still, a menu open), a keep-alive this often (s), so the others don't mark the rider away. */
    keepAlive: 2,
    /**
     * Milestone 38: alone in a lobby (nobody else, or only riders gone silent),
     * no poses go out, only a keep-alive this often (s), under the Worker's
     * SILENT_CLOSE_S (90). A rider joining gets the pose at once.
     */
    aloneKeepAlive: 20,
    /** Milestone 38's quick join: past this (s) with no lobby joined (the list, making one, or the socket), ride alone with a note. The map loads meanwhile. */
    quickJoinCap: 6,
    /**
     * Others are drawn this far behind the newest sample (s): the jitter
     * measured (the mean arrival error, times `jitterMul`) plus one message's
     * span, held between min and max. Never ahead of the newest sample.
     */
    delayMin: 0.25,
    delayMax: 0.8,
    jitterMul: 2.5,
    /** How quickly the measured jitter follows (0..1 per message), and how fast an estimate of when messages should arrive drifts later (s per s) so a slow sender's clock can't run away. */
    jitterFollow: 0.06,
    arrivalDrift: 0.02,
    /** A message this much later than expected (s) starts that rider's timeline over (they were away, or the network stalled). */
    resync: 1,
    /**
     * A late message: past the newest sample, another rider carries on along
     * their last velocity for at most this long (s), then holds still, so a
     * late message doesn't freeze them. When it comes, the gap between that
     * guess and where they really were fades out with this time constant (s),
     * unless it's over `smoothMax` m (summed over x, y, z: then it shows at once).
     */
    extrapolate: 0.12,
    smoothBack: 0.12,
    smoothMax: 4,
    /** Silence (s) before a rider shows as away (faded, "away" on the tag), and before they're removed. */
    away: 5,
    remove: 60,
    /** How faded an away rider is (0..1 opacity of the body). */
    awayFade: 0.45,
    /** The connection: a ping this often (s; Cloudflare answers it free), dead after this long with no answer (s). */
    ping: 2,
    dead: 6,
    /** Reconnect waits (s): the first, doubling up to the last; and how long the first connect may take before saying it can't reach the server (s). */
    retryFirst: 1,
    retryMax: 15,
    connectTimeout: 10,
    /** How often the lobby lists refresh while open (s; milestone 33, the user's pick: 30, or the Refresh button). */
    listEvery: 30,
    /** How many lobbies' pings each refresh times (one light request each; the first ones listed). */
    listPings: 10,
    /** Riders drawn in full by detail level (the nearest first); the rest are simple stand-ins, as is anyone past `near` m. Name tags on the nearest `tags`. */
    draw: {
      low: { full: 3, near: 50, tags: 6 },
      medium: { full: 8, near: 100, tags: 12 },
      high: { full: 15, near: 100, tags: 15 },
    },
    /** Name tags: height over the head (m) and size on screen (fraction of the view's height). */
    tagHeight: 2.15,
    tagSize: 0.032,
    /** A shot hits a rider whose body (a capsule this wide, from the snow to this height) the ray passes through (m). */
    hitRadius: 0.45,
    hitHeight: 1.8,
    /** A rider hit (sim/skier.ts knockDown): pushed this fast along the shot and up (m/s), tumbling at this rate (rad/s). */
    knock: 5,
    knockUp: 2.5,
    knockSpin: 7,
    /** Chat lines shown at once, and how long each stays (s). */
    chatLines: 6,
    chatShow: 12,
    /**
     * Snowballs (milestone 34, the user's picks): one throw every `every` s
     * (the Worker passes on one per online/mpRules.ts BALL_GAP_MS, a little
     * less, so keep this above it), at the nearest rider within `range` m and
     * `cone`° of where the camera faces (crashed and away riders skipped),
     * else straight ahead, rising at `aheadUp` of the speed. It flies at
     * `speed` m/s under `gravity`, aimed `aimHeight` m over the target's
     * feet where their velocity takes them (at most `maxFlight` s ahead),
     * and keeps going `after` s past that point before it's dropped. It
     * hits a body `hitRadius` wide and `hitHeight` tall, tested at `checks`
     * points along each frame's flight. A hit banks the combo of the rider
     * hit (the thrower's is untouched).
     */
    snowball: {
      every: 2,
      range: 40,
      cone: 60,
      speed: 30,
      gravity: 12,
      aheadUp: 0.18,
      aimHeight: 1,
      maxFlight: 2,
      after: 1.2,
      hitRadius: 0.8,
      hitHeight: 1.8,
      checks: 4,
      /** Thrown from this high over the feet (m) and this far ahead of them. */
      handHeight: 1.5,
      handAhead: 0.35,
      /** The ball's size (m) and color. */
      radius: 0.11,
      color: '#f4f8ff',
      /**
       * The burst (render/snowFx.ts burst): fine particles, their speed (m/s),
       * life (s) and size (m), plus `clumps` heavier chunks of packed snow;
       * on the snow it's `snowShare` of that, at the throw `throwShare`.
       */
      puff: { count: 60, speed: 4.2, life: 0.85, size: 0.17, clumps: 12 },
      snowShare: 0.6,
      throwShare: 0.15,
      /** Flakes shed behind a ball in flight from `from` s after the throw (clear of the thrower's camera): this many a second, living `life` s, `size` m, drifting off at up to `spread` m/s. */
      trail: { from: 0.1, rate: 50, life: 0.45, size: 0.07, spread: 0.6 },
      /** The throw's puff is this much finer than a burst. */
      throwSize: 0.45,
      /** Heard out to this far (m), and the two sounds' gains. */
      hearFar: 70,
      throwGain: 0.35,
      hitGain: 0.6,
    },
  },
};
