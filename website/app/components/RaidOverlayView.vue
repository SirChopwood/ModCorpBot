<script setup lang="ts">
/**
 * The raid overlay, laid out for a full 16:9 OBS browser source:
 *
 *   - top: one bar for the encounter, with every team's progress layered on the same track
 *     (the shortest drawn on top, so each team stays visible) and a marker with the team's name;
 *   - middle: a banner with the title and subtitle, and the announcement above them;
 *   - bottom left: a dial counting down to the next round start or end.
 *
 * Sizes are in vw so the layout scales with whatever size the source is set to. OBS's browser
 * source is an older Chromium, so the CSS avoids newer features (inset, flex gap, color-mix).
 */
import type { RaidOverlay } from '~~/server/database/raid-types';

const props = defineProps<{
  overlay: RaidOverlay;
  /** The current time, ticking, from the page. */
  now: number;
  /** The announcement, or '' once it has expired. */
  announcement: string;
}>();

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

const clampPercent = (n: number) => Math.min(100, Math.max(0, n));

// ───── Bar ─────

/**
 * Every team's fill, in the server's (stable) team order. Reordering the DOM as teams overtake
 * each other would cut their width transitions short, so stacking is done with z-index instead:
 * the narrowest fill gets the highest layer and is drawn on top.
 */
const fills = computed(() => {
  const teams = props.overlay.boss.teams.map((t) => ({ ...t, percent: clampPercent(t.percent) }));
  const widestFirst = [...teams].sort((a, b) => b.percent - a.percent);

  return teams.map((t) => ({ ...t, layer: widestFirst.indexOf(t) + 1 }));
});

const barLabel = computed(() => {
  const { mode, label } = props.overlay.boss;
  return label || (mode === 'hp' ? 'HP' : 'Progress');
});

const showBar = computed(() => props.overlay.boss.mode !== 'none' && fills.value.length > 0);

// ───── Markers ─────

/*
 * Name markers under the bar. Each label is pushed sideways by its own position (left-aligned at
 * 0%, centred at 50%, right-aligned at 100%), so it never runs off the bar's ends. A label that
 * would overlap one already placed drops to the next row.
 *
 * Label widths are estimated from their length; these numbers follow the CSS below.
 */

/** The bar's width: the full width less .bar-area's 5vw either side. */
const BAR_WIDTH_VW = 90;

/** A generous average character width at the marker's 0.95vw font size. */
const CHAR_WIDTH_VW = 0.6;

/** Long team names are cut off with an ellipsis at this width (.team-name's max-width). */
const NAME_MAX_VW = 12;

/** Space kept between two labels on the same row. */
const LABEL_GAP_VW = 1;

/** Where a label sits along the bar, in percent of the bar's width. */
function labelSpan(name: string, percentText: string, percent: number) {
  const nameVw = Math.min(NAME_MAX_VW, name.length * CHAR_WIDTH_VW);
  const labelVw = nameVw + (percentText.length + 1) * CHAR_WIDTH_VW;
  const width = (labelVw / BAR_WIDTH_VW) * 100;

  // Matches the CSS: the label starts at its marker and is shifted left by percent% of its width.
  const start = percent - (percent * width) / 100;
  return { start, end: start + width };
}

const LABEL_GAP_PERCENT = (LABEL_GAP_VW / BAR_WIDTH_VW) * 100;

const markers = computed(() => {
  const spans = fills.value.map((t) => {
    const percentText = `${Math.round(t.percent)}%`;
    return { ...t, percentText, ...labelSpan(t.name, percentText, t.percent), row: 0 };
  });

  // Place the narrowest fills first, so the leading teams are the ones that drop down.
  const placed: typeof spans = [];
  const narrowestFirst = [...spans].sort((a, b) => a.percent - b.percent);

  for (const m of narrowestFirst) {
    const clashes = (row: number) => placed.some((p) => p.row === row
      && m.start < p.end + LABEL_GAP_PERCENT
      && p.start < m.end + LABEL_GAP_PERCENT);

    while (clashes(m.row)) m.row++;
    placed.push(m);
  }

  // Drawn in the stable team order, like the fills.
  return spans;
});

// ───── Timer ─────

const timer = computed(() => {
  const t = props.overlay.timer;
  if (t.mode === 'none' || !t.endsAt) return null;

  const left = Math.max(0, t.endsAt - props.now);
  const seconds = Math.ceil(left / 1000);

  // Without a start time the dial has nothing to count down from, so it stays full.
  const hasStart = !!t.startsAt && t.endsAt > t.startsAt;
  const total = hasStart ? t.endsAt - t.startsAt! : left || 1;

  const minutes = Math.floor(seconds / 60);
  const secondsPart = String(seconds % 60).padStart(2, '0');

  return {
    text: `${minutes}:${secondsPart}`,
    /** How much is left, 0 to 1, for the dial. */
    fraction: Math.min(1, Math.max(0, left / total)),
  };
});

/** The dial is a quarter circle; its length, for the stroke that shows time left. */
const DIAL_RADIUS = 90;
const DIAL_LENGTH = (Math.PI * DIAL_RADIUS) / 2;

/** The quarter circle's path, in the svg's 120 × 120 box. */
const DIAL_PATH = `M 10 ${110 - DIAL_RADIUS} A ${DIAL_RADIUS} ${DIAL_RADIUS} 0 0 1 ${10 + DIAL_RADIUS} 110`;

const dialStyle = computed(() => ({
  strokeDasharray: DIAL_LENGTH,
  strokeDashoffset: DIAL_LENGTH * (1 - (timer.value?.fraction ?? 0)),
}));

// ───── Banner ─────

const hasBanner = computed(() => {
  const { title, subtitle } = props.overlay.message;
  return !!(props.announcement || title || subtitle);
});
</script>

<template>
  <div class="raid-overlay">
    <!-- ───── Bar ───── -->
    <Transition name="fade">
      <section v-if="showBar" class="bar-area" :aria-label="barLabel">
        <p class="bar-label">{{ barLabel }}</p>

        <div class="track">
          <span
            v-for="t in fills"
            :key="t.teamId"
            class="fill"
            :style="{ width: `${t.percent}%`, zIndex: t.layer, '--team': hex(t.colour) }"
          />
        </div>

        <div class="markers">
          <span
            v-for="m in markers"
            :key="m.teamId"
            class="marker"
            :style="{ left: `${m.percent}%`, '--row': m.row, '--shift': `${-m.percent}%`, '--team': hex(m.colour) }"
          >
            <span class="arrow" aria-hidden="true">▲</span>
            <span class="name"><span class="team-name">{{ m.name }}</span> {{ m.percentText }}</span>
          </span>
        </div>
      </section>
    </Transition>

    <!-- ───── Banner ───── -->
    <Transition name="fade">
      <section v-if="hasBanner" class="banner">
        <Transition name="fade">
          <p v-if="announcement" class="kicker">{{ announcement }}</p>
        </Transition>

        <p v-if="overlay.message.title" class="title">
          <span class="ornament" aria-hidden="true" />
          <span class="title-text">{{ overlay.message.title }}</span>
          <span class="ornament flip" aria-hidden="true" />
        </p>

        <p v-if="overlay.message.subtitle" class="subtitle">{{ overlay.message.subtitle }}</p>
      </section>
    </Transition>

    <!-- ───── Timer ───── -->
    <Transition name="fade">
      <section v-if="timer" class="timer" aria-label="Time until the round starts or ends">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <path class="dial-track" :d="DIAL_PATH" />
          <path class="dial-fill" :d="DIAL_PATH" :style="dialStyle" />
        </svg>

        <span class="time">{{ timer.text }}</span>
      </section>
    </Transition>
  </div>
</template>

<style scoped>
.raid-overlay {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  pointer-events: none;
  color: #fff;
  text-shadow: 0 0.1vw 0.3vw rgba(0, 0, 0, 0.7);
}

.raid-overlay p { margin: 0; }

/* ───── Bar ───── */

.bar-area {
  position: absolute;
  top: 2.2vw;
  left: 5vw;
  right: 5vw;
}

.bar-label {
  font-size: 1.1vw;
  margin-bottom: 0.4vw;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.track {
  position: relative;
  height: 1.5vw;
  background: rgba(10, 20, 40, 0.55);
  border: 0.15vw solid rgba(255, 255, 255, 0.85);
  border-radius: 0.3vw;
  overflow: hidden;
}

.fill {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  background: var(--team);
  /* A thin dark edge, so a fill ending inside a wider one is still visible. */
  box-shadow: 0.15vw 0 0 rgba(0, 0, 0, 0.6);
  transition: width 0.8s ease;
}

.markers { position: relative; height: 4vw; }

/* A zero-width anchor at the team's point on the bar; the arrow is centred on it. */
.marker {
  position: absolute;
  /* One row: the arrow (0.9vw) plus a line of the name (0.95vw × 1.2). */
  top: calc(var(--row) * 2.1vw);
  width: 0;
  white-space: nowrap;
  transition: left 0.8s ease;
}

.marker .arrow {
  display: block;
  width: max-content;
  transform: translateX(-50%);
  color: var(--team);
  font-size: 0.9vw;
  line-height: 1;
}

/* Shifted left by its own position along the bar, so it stays within the bar's ends. */
.marker .name {
  display: block;
  width: max-content;
  transform: translateX(var(--shift));
  font-size: 0.95vw;
  line-height: 1.2;
}

.marker .team-name {
  display: inline-block;
  max-width: 12vw;
  overflow: hidden;
  text-overflow: ellipsis;
  vertical-align: bottom;
}

/* ───── Banner ───── */

.banner {
  position: absolute;
  top: 18vw;
  left: 0;
  right: 0;
  padding: 0.9vw 0;
  text-align: center;
  background: linear-gradient(90deg, transparent, rgba(40, 100, 220, 0.75) 30%, rgba(40, 100, 220, 0.75) 70%, transparent);
}

.kicker {
  font-size: 1.1vw;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.9;
}

.title {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 2.4vw;
  font-weight: 700;
  text-transform: uppercase;
}

/* Space either side of the title text (flex gap is too new for older OBS versions). */
.title-text { margin: 0 1vw; }

/* A line ending in a small diamond, either side of the title. */
.ornament {
  position: relative;
  flex-shrink: 0;
  width: 6vw;
  height: 0.15vw;
  background: linear-gradient(90deg, transparent, #fff);
}

.ornament::after {
  content: '';
  position: absolute;
  right: -0.35vw;
  top: 50%;
  width: 0.5vw;
  height: 0.5vw;
  border: 0.15vw solid #fff;
  transform: translateY(-50%) rotate(45deg);
}

.ornament.flip { transform: scaleX(-1); }

.subtitle {
  font-size: 1vw;
  font-weight: 700;
  text-transform: uppercase;
}

/* ───── Timer ───── */

.timer {
  position: absolute;
  left: 1.5vw;
  bottom: 1.5vw;
  width: 11vw;
  height: 11vw;
}

.timer svg { width: 100%; height: 100%; overflow: visible; }

.dial-track, .dial-fill { fill: none; stroke-width: 9; stroke-linecap: round; }
.dial-track { stroke: rgba(10, 20, 40, 0.55); }
.dial-fill { stroke: #fff; transition: stroke-dashoffset 0.25s linear; }

.time {
  position: absolute;
  left: 1.2vw;
  bottom: 1.2vw;
  font-size: 2.2vw;
  font-variant-numeric: tabular-nums;
}

/* ───── Fading ───── */

.fade-enter-active, .fade-leave-active { transition: opacity 0.6s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
