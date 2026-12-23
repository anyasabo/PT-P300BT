<script lang="ts">
  import type { Designer } from '../designer.svelte';
  import { canListFonts } from '../fonts';

  let { designer }: { designer: Designer } = $props();
  let fileInput: HTMLInputElement;

  let asked = false;

  // The browser asks for the font permission only after a click. The first click
  // on the closed list asks for it. The next click opens the list, also after a denial.
  function askForFonts(event: MouseEvent) {
    if (asked || designer.installedFonts || !canListFonts()) return;
    asked = true;
    event.preventDefault();
    void designer.listFonts();
  }

  function addFile() {
    const file = fileInput.files?.[0];
    if (file) void designer.addFontFile(file);
    fileInput.value = ''; // The user can then load the same file again.
  }
</script>

<div class="field">
  <label for="fontname">Font</label>
  <select
    id="fontname"
    aria-describedby="font-status"
    value={designer.fontFamily}
    onmousedown={askForFonts}
    onchange={(e) => designer.selectFont(e.currentTarget.value)}
  >
    {#each designer.loadedFonts as family (family)}
      <option value={family}>{family} (loaded)</option>
    {/each}
    {#each designer.fontFamilies as family (family)}
      <option value={family}>{family}</option>
    {/each}
  </select>
</div>

{#if designer.fontStyles.length > 1}
  <div class="field">
    <label for="fontstyle">Style</label>
    <select
      id="fontstyle"
      value={designer.fontStyle}
      onchange={(e) => designer.selectStyle(e.currentTarget.value)}
    >
      {#each designer.fontStyles as { style, postscriptName } (postscriptName)}
        <option value={postscriptName}>{style}</option>
      {/each}
    </select>
  </div>
{/if}

<div class="row">
  {#if canListFonts()}
    <button
      id="font-list-btn"
      class="btn btn-ghost"
      type="button"
      onclick={() => designer.listFonts()}
    >
      List installed fonts
    </button>
  {/if}
  <button id="font-upload-btn" class="btn btn-ghost" type="button" onclick={() => fileInput.click()}>
    Load font file…
  </button>
  <input
    id="font-upload"
    type="file"
    accept=".ttf,.otf,.ttc,.woff,.woff2"
    hidden
    bind:this={fileInput}
    onchange={addFile}
  >
</div>
<p id="font-status" class="hint" role="status">{designer.fontNote}</p>

<div class="field">
  <label for="ligatures">Font feature</label>
  <select
    id="ligatures"
    aria-describedby="ligature-status"
    disabled={!designer.ligatureFeatures.length}
    bind:value={designer.ligatures}
  >
    <option value="">(off)</option>
    {#each designer.ligatureFeatures as feature (feature)}
      <option value={feature}>{feature}</option>
    {/each}
  </select>
  <p id="ligature-status" class="hint">
    {#if designer.ligatureFeatures.length}
      Turns on one OpenType feature of this font, for example a zero with a slash.
    {:else}
      This font has no OpenType features that the page can turn on.
    {/if}
  </p>
</div>
