<script lang="ts">
  import { tick } from 'svelte';
  import type { Designer } from '../designer.svelte';

  let { designer }: { designer: Designer } = $props();
  let fileInput: HTMLInputElement;
  let addButton: HTMLButtonElement;
  let list = $state<HTMLUListElement>();

  function addFiles() {
    void designer.addImages([...(fileInput.files ?? [])]);
    fileInput.value = ''; // The user can then add the same file again.
  }

  // Keep the keyboard focus near the image that is gone.
  async function remove(id: number, index: number) {
    designer.removeImage(id);
    await tick();
    const buttons = list?.querySelectorAll('button') ?? [];
    (buttons[Math.min(index, buttons.length - 1)] ?? addButton).focus();
  }
</script>

<p class="hint">
  Images print to the left of the text, on the same label. The first image is at the left end.
</p>

{#if designer.images.length}
  <ul id="image-list" class="image-list" bind:this={list}>
    {#each designer.images as { id, name, url }, index (id)}
      <li>
        <img src={url} alt="">
        <span class="name">{name}</span>
        <button
          class="btn btn-ghost"
          type="button"
          aria-label="Remove {name}"
          onclick={() => remove(id, index)}
        >
          Remove
        </button>
      </li>
    {/each}
  </ul>
{/if}

<div class="row">
  <button
    id="image-add"
    class="btn btn-ghost"
    type="button"
    bind:this={addButton}
    onclick={() => fileInput.click()}
  >
    Add images…
  </button>
  <input
    id="image-file"
    type="file"
    accept="image/*"
    multiple
    hidden
    bind:this={fileInput}
    onchange={addFiles}
  >
</div>

<div class="field check">
  <label>
    <input
      type="checkbox"
      id="separate_images"
      aria-describedby="separate-images-hint"
      bind:checked={designer.separateImages}
    >
    Print each image as its own label
  </label>
  <p id="separate-images-hint" class="hint">
    The labels print one after the other. If there is text, it is on each label.
  </p>
</div>
