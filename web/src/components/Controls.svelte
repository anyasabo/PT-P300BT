<script lang="ts">
  import type { Designer } from '../designer.svelte';
  import type { SettingKey } from '../settings';
  import FontPicker from './FontPicker.svelte';
  import ImageList from './ImageList.svelte';
  import Setting from './Setting.svelte';

  let { designer }: { designer: Designer } = $props();

  const TEXT: SettingKey[] = ['center_text', 'uniform_font', 'mono_emoji', 'emoji_print_area'];
  const SIZE: SettingKey[] = [
    'font_scale',
    'fixed_font_size',
    'line_spacing',
    'text_size',
    'fixed_width',
    'tape_width',
    'h_padding',
    'end_margin',
    'v_shift',
    'tab_width',
    'lines',
  ];
  const INK: SettingKey[] = [
    'threshold',
    'fill',
    'stroke_width',
    'stroke_fill',
    'luma_lo',
    'luma_hi',
    'unicode',
  ];
  const IMAGES: SettingKey[] = ['resize', 'merge_gap', 'x_merge', 'y_merge', 'white_level'];
  const PRINTER: SettingKey[] = ['no_print', 'auto_cut', 'no_feed', 'nocomp'];
</script>

{#snippet settings(keys: SettingKey[])}
  {#each keys as key (key)}
    <Setting {designer} {key} />
  {/each}
{/snippet}

<section class="panel controls" aria-label="Label">
  <details class="group" open>
    <summary>Text and font</summary>
    <div class="group-body">
      <div class="field">
        <label for="text">Label text</label>
        <textarea id="text" rows="4" aria-describedby="text-hint" bind:value={designer.text}
        ></textarea>
        <p id="text-hint" class="hint">Each line is a line on the label.</p>
      </div>
      <FontPicker {designer} />
      {@render settings(TEXT)}
    </div>
  </details>

  <details class="group">
    <summary>Images</summary>
    <div class="group-body">
      <ImageList {designer} />
      <div class="grid2">{@render settings(IMAGES)}</div>
    </div>
  </details>

  <details class="group">
    <summary>Size and position</summary>
    <div class="group-body grid2">{@render settings(SIZE)}</div>
  </details>

  <details class="group">
    <summary>Ink and characters</summary>
    <div class="group-body grid2">{@render settings(INK)}</div>
  </details>

  <details class="group">
    <summary>Printer options</summary>
    <div class="group-body">{@render settings(PRINTER)}</div>
  </details>

  <button
    id="reset-settings"
    class="btn btn-ghost"
    type="button"
    onclick={() => designer.resetSettings()}
  >
    Reset settings
  </button>
</section>
