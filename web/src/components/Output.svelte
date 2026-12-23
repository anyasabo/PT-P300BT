<!-- The log of the printer connection, for a person who looks for the cause of a problem. -->
<script lang="ts">
  import type { Designer } from '../designer.svelte';

  let { designer }: { designer: Designer } = $props();
  let output: HTMLElement;

  $effect(() => {
    if (designer.log.length) output.scrollTop = output.scrollHeight;
  });
</script>

<details class="group log-group">
  <summary>Printer log</summary>
  <div class="group-body">
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <section class="log" aria-label="Printer log" tabindex="0" bind:this={output}>
      <pre id="log">{designer.log.join('\n')}</pre>
    </section>
    <div class="row">
      <button
        id="log-copy"
        class="btn btn-ghost"
        type="button"
        onclick={() => designer.copyLog()}
      >
        Copy log
      </button>
      <button id="log-clear" class="btn btn-ghost" type="button" onclick={() => (designer.log = [])}>
        Clear log
      </button>
    </div>
  </div>
</details>
