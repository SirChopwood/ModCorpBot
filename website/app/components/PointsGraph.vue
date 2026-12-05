<script setup lang="ts">
/**
 * Cumulative points per team over time, drawn with Chart.js.
 *
 * Lines use each team's own colour (colour follows the team). Names are labelled at the line ends
 * and in the legend, so identity never relies on colour alone. Hovering anywhere shows a crosshair
 * and every team's total at that moment, highest first.
 */
import type { Chart, ChartDataset, Plugin } from 'chart.js';

interface Team {
  id: number;
  name: string;
  colour: number;
}

interface Graph {
  buckets: number[];
  series: { teamId: number; points: number[] }[];
}

const props = withDefaults(defineProps<{
  teams: Team[];
  graph: Graph;
  height?: number;
  legend?: boolean;
  /** Base font size in pixels. Overlays pass a bigger one so it reads on stream. */
  fontSize?: number;
}>(), { height: 260, legend: true, fontSize: 12 });

type Point = { x: number; y: number };
type LineChart = Chart<'line', Point[]>;

const canvas = ref<HTMLCanvasElement | null>(null);
const enoughData = computed(() => props.graph.buckets.length >= 2);

// Chart.js must not be made reactive (Vue's proxies break it), so it lives in a plain variable.
let chart: LineChart | null = null;

// ───── Helpers ─────

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

function time(ms: number) {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function teamFor(id: number) {
  return props.teams.find((t) => t.id === id);
}

/** The text colour around the chart, so it matches the page (and the white overlay text). */
function inkColour() {
  return canvas.value ? getComputedStyle(canvas.value).color : '#000';
}

/**
 * The ink colour at a lower opacity, for grid lines and secondary text.
 * Built as plain rgba(), since older browsers (like OBS's) can't use color-mix() on a canvas.
 */
function faded(colour: string, alpha: number) {
  const [r = 0, g = 0, b = 0] = colour.match(/\d+(\.\d+)?/g)?.map(Number) ?? [];
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Latest total per team, highest first: used for the screen-reader table. */
const latest = computed(() => props.graph.series
  .map((s) => ({
    id: s.teamId,
    name: teamFor(s.teamId)?.name ?? `Team ${s.teamId}`,
    points: s.points[s.points.length - 1] ?? 0,
  }))
  .sort((a, b) => b.points - a.points));

// ───── Data ─────

function datasets(): ChartDataset<'line', Point[]>[] {
  return props.graph.series.map((s) => {
    const team = teamFor(s.teamId);
    const colour = hex(team?.colour ?? 0x888888);
    const last = s.points.length - 1;

    return {
      label: team?.name ?? `Team ${s.teamId}`,
      data: s.points.map((y, i) => ({ x: props.graph.buckets[i] ?? 0, y })),
      borderColor: colour,
      backgroundColor: colour,
      borderWidth: 2,
      tension: 0,

      // Only the latest point gets a marker; the rest appear on hover.
      pointRadius: (ctx) => (ctx.dataIndex === last ? 4 : 0),
      pointHoverRadius: 5,
      pointBorderWidth: 2,
      pointBorderColor: 'transparent',
    };
  });
}

// ───── Plugins ─────

/** A vertical line under the pointer, so it is clear which moment the tooltip describes. */
const crosshair: Plugin<'line'> = {
  id: 'crosshair',
  afterDatasetsDraw(c) {
    const active = c.tooltip?.getActiveElements();
    if (!active?.length) return;

    const x = active[0]!.element.x;
    const { top, bottom } = c.chartArea;

    c.ctx.save();
    c.ctx.strokeStyle = faded(inkColour(), 0.35);
    c.ctx.lineWidth = 1;
    c.ctx.beginPath();
    c.ctx.moveTo(x, top);
    c.ctx.lineTo(x, bottom);
    c.ctx.stroke();
    c.ctx.restore();
  },
};

/** Each team's name and total beside the end of its line, nudged apart so they never overlap. */
const endLabels: Plugin<'line'> = {
  id: 'endLabels',
  afterDatasetsDraw(c) {
    const gap = props.fontSize + 3;

    const ends = c.data.datasets.map((ds, i) => {
      const meta = c.getDatasetMeta(i);
      const point = meta.data[meta.data.length - 1];
      const value = (ds.data[ds.data.length - 1] as Point | undefined)?.y ?? 0;

      return { label: `${ds.label} ${value}`, x: point?.x ?? 0, y: point?.y ?? 0, hidden: !point || meta.hidden };
    });

    const sorted = ends.filter((e) => !e.hidden).sort((a, b) => a.y - b.y);

    c.ctx.save();
    c.ctx.font = `${props.fontSize}px ${getComputedStyle(canvas.value!).fontFamily}`;
    c.ctx.fillStyle = inkColour();
    c.ctx.textBaseline = 'middle';

    let previous = -Infinity;
    for (const end of sorted) {
      const y = Math.max(end.y, previous + gap);
      previous = y;
      c.ctx.fillText(end.label, end.x + 8, y);
    }

    c.ctx.restore();
  },
};

// ───── Chart ─────

async function createChart() {
  if (!canvas.value || !enoughData.value) return;

  // Loaded on demand, so pages without a graph don't download Chart.js.
  const { Chart, LineController, LineElement, PointElement, LinearScale, Tooltip, Legend } = await import('chart.js');
  Chart.register(LineController, LineElement, PointElement, LinearScale, Tooltip, Legend);

  const ink = inkColour();
  const font = { size: props.fontSize, family: getComputedStyle(canvas.value).fontFamily };

  chart = new Chart<'line', Point[]>(canvas.value, {
    type: 'line',
    data: { datasets: datasets() },
    plugins: [crosshair, endLabels],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,

      // Room on the right for the end labels.
      layout: { padding: { right: props.fontSize * 9, top: 4 } },

      // Hovering anywhere picks the nearest moment and shows every team at it.
      interaction: { mode: 'index', intersect: false },

      scales: {
        x: {
          type: 'linear',
          // Start and end at the data, rather than at rounded-out times.
          bounds: 'data',
          min: props.graph.buckets[0],
          max: props.graph.buckets[props.graph.buckets.length - 1],
          ticks: { color: faded(ink, 0.6), font, maxTicksLimit: 6, callback: (v) => time(Number(v)) },
          grid: { display: false },
          border: { color: faded(ink, 0.25) },
        },
        y: {
          beginAtZero: true,
          ticks: { color: faded(ink, 0.6), font, precision: 0 },
          grid: { color: faded(ink, 0.12) },
          border: { display: false },
        },
      },

      plugins: {
        legend: {
          display: props.legend && props.graph.series.length > 1,
          position: 'top',
          align: 'start',
          labels: { color: ink, font, usePointStyle: true, pointStyle: 'rectRounded', boxWidth: 10, boxHeight: 10 },
        },
        tooltip: {
          titleFont: font,
          bodyFont: font,
          usePointStyle: true,
          itemSort: (a, b) => (b.parsed.y ?? 0) - (a.parsed.y ?? 0),
          callbacks: {
            title: (items) => time(items[0]?.parsed.x ?? 0),
            label: (item) => ` ${item.dataset.label}: ${item.parsed.y}`,
          },
        },
      },
    },
  });
}

function destroyChart() {
  chart?.destroy();
  chart = null;
}

/** Live updates change the graph in place; redraw without animation. */
async function refreshChart() {
  if (!enoughData.value) {
    destroyChart();
    return;
  }

  if (!chart) {
    await nextTick(); // the canvas only exists once there is enough data
    await createChart();
    return;
  }

  chart.data.datasets = datasets();
  chart.options.scales!.x!.min = props.graph.buckets[0];
  chart.options.scales!.x!.max = props.graph.buckets[props.graph.buckets.length - 1];
  chart.options.plugins!.legend!.display = props.legend && props.graph.series.length > 1;
  chart.update('none');
}

onMounted(createChart);
onBeforeUnmount(destroyChart);
watch(() => [props.graph, props.teams], refreshChart, { deep: true });
</script>

<template>
  <figure class="points-graph">
    <p v-if="!enoughData" class="empty">The graph appears once points have been scored for a while.</p>

    <template v-else>
      <div class="frame" :style="{ height: `${height}px` }">
        <canvas ref="canvas" role="img" aria-label="Team points over time" />
      </div>

      <!-- The same totals as text, for screen readers. -->
      <table class="sr-only">
        <caption>Latest team points</caption>
        <tbody>
          <tr v-for="t in latest" :key="t.id">
            <th scope="row">{{ t.name }}</th>
            <td>{{ t.points }}</td>
          </tr>
        </tbody>
      </table>
    </template>
  </figure>
</template>

<style scoped>
.points-graph { margin: 0; }
.frame { position: relative; width: 100%; }

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
