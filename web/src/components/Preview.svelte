<script lang="ts">
  import type { Designer } from '../designer.svelte';
  import { ctx2d } from '../label/canvas';
  import { type Label, printedDots } from '../raster';
  import { fitScale, TRUE_SIZE, zoomIn, zoomOut } from '../zoom';

  let { designer }: { designer: Designer } = $props();

  const GAP_DOTS = 12; // between two labels
  const PADDING_PX = 32; // of .canvas-wrap, left and right

  let canvas = $state<HTMLCanvasElement>();
  let wrap = $state<HTMLElement>();
  let wrapWidth = $state(0);
  let zoom = $state<number | null>(null); // null = fit
  let sheet = $state.raw<HTMLCanvasElement | null>(null);

  const pixelRatio = window.devicePixelRatio || 1;
  const scale = $derived.by(() => {
    if (zoom !== null) return zoom;
    return sheet ? fitScale(sheet.width, Math.max(wrapWidth - PADDING_PX, 100), pixelRatio) : 1;
  });

  const description = $derived.by(() => {
    const parts = [designer.text.trim() && `the text “${designer.text.trim()}”`];
    const images = designer.images.length;
    if (images) parts.push(images === 1 ? '1 image' : `${images} images`);
    return `Label with ${parts.filter(Boolean).join(' and ')}. ${designer.labelInfo}`;
  });

  // One canvas with all labels: below each other, or side by side for the raster.
  function makeSheet(labels: Label[]): HTMLCanvasElement {
    const pictures = labels.map((l) => (designer.showRaster ? l.raster : printedDots(l)));
    const across = designer.showRaster;
    const total = (size: 'width' | 'height') =>
      pictures.reduce((sum, p) => sum + p[size] + GAP_DOTS, -GAP_DOTS);
    const largest = (size: 'width' | 'height') => Math.max(...pictures.map((p) => p[size]));
    const out = document.createElement('canvas');
    out.width = across ? total('width') : largest('width');
    out.height = across ? largest('height') : total('height');
    const ctx = ctx2d(out);
    let at = 0;
    for (const picture of pictures) {
      ctx.drawImage(picture, across ? at : 0, across ? 0 : at);
      at += (across ? picture.width : picture.height) + GAP_DOTS;
    }
    return out;
  }

  $effect(() => {
    sheet = designer.preview && makeSheet(designer.preview.labels);
  });

  // The canvas has one pixel for each dot. CSS does the zoom.
  $effect(() => {
    if (!canvas || !sheet) return;
    canvas.width = sheet.width;
    canvas.height = sheet.height;
    ctx2d(canvas).drawImage(sheet, 0, 0);
  });

  function savePng() {
    if (!sheet) return;
    const link = document.createElement('a');
    link.download = 'label.png';
    link.href = sheet.toDataURL('image/png');
    link.click();
  }

  let pan: { x: number; y: number; left: number; top: number } | null = $state(null);

  function startPan(event: PointerEvent) {
    if (!wrap || !canvas) return;
    pan = { x: event.clientX, y: event.clientY, left: wrap.scrollLeft, top: wrap.scrollTop };
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function movePan(event: PointerEvent) {
    if (!pan || !wrap) return;
    wrap.scrollLeft = pan.left - (event.clientX - pan.x);
    wrap.scrollTop = pan.top - (event.clientY - pan.y);
  }
</script>

<div class="toolbar">
  <button
    id="zoom-out"
    class="btn btn-icon"
    type="button"
    aria-label="Zoom out"
    onclick={() => (zoom = zoomOut(scale, pixelRatio))}
  >
    −
  </button>
  <button
    id="zoom-in"
    class="btn btn-icon"
    type="button"
    aria-label="Zoom in"
    onclick={() => (zoom = zoomIn(scale, pixelRatio))}
  >
    +
  </button>
  <button id="zoom-fit" class="btn btn-ghost" type="button" onclick={() => (zoom = null)}>
    Fit
  </button>
  <button id="zoom-tape" class="btn btn-ghost" type="button" onclick={() => (zoom = TRUE_SIZE)}>
    Real size
  </button>
  <span id="zoom-info" class="hint">{sheet ? `${Math.round(scale * 100)}%` : ''}</span>
  <span id="label-info" class="hint label-info">{designer.labelInfo}</span>
</div>

{#if designer.labelProblem}
  <p id="label-problem" class="problem">{designer.labelProblem}</p>
{/if}

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<section
  id="canvas-wrap"
  class="canvas-wrap"
  aria-label="Label preview"
  tabindex="0"
  bind:this={wrap}
  bind:clientWidth={wrapWidth}
>
  {#if sheet}
    <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
    <canvas
      id="preview-canvas"
      role="img"
      aria-label={description}
      class={{ dragging: pan !== null }}
      style:width="{sheet.width * scale}px"
      style:height="{sheet.height * scale}px"
      style:image-rendering={scale * pixelRatio < 1 ? 'auto' : 'pixelated'}
      bind:this={canvas}
      onpointerdown={startPan}
      onpointermove={movePan}
      onpointerup={() => (pan = null)}
      onpointercancel={() => (pan = null)}
    ></canvas>
  {:else}
    <p class="preview-empty">The label shows here.</p>
  {/if}
</section>

<div class="toolbar">
  <label class="toggle">
    <input type="checkbox" id="auto_preview" bind:checked={designer.livePreview}>
    Live preview
  </label>
  <label class="toggle">
    <input type="checkbox" id="preview_conv" bind:checked={designer.showRaster}>
    Show printer data
  </label>
  <span class="spacer"></span>
  <button
    id="refresh-btn"
    class="btn btn-ghost"
    type="button"
    onclick={() => designer.renderPreview()}
  >
    Refresh preview
  </button>
  <button id="save-png" class="btn btn-ghost" type="button" disabled={!sheet} onclick={savePng}>
    Save PNG…
  </button>
</div>
