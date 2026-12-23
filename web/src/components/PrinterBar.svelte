<!-- The connection, the Print button and the result of the last action. -->
<script lang="ts">
  import type { Designer } from '../designer.svelte';

  let { designer, onhelp }: { designer: Designer; onhelp: () => void } = $props();

  const isConnecting = $derived(designer.connection === 'connecting');
</script>

<div class="toolbar printer-bar">
  <!-- aria-disabled and not disabled: a disabled button loses the keyboard focus. -->
  <button
    id="connect-btn"
    class="btn btn-primary"
    type="button"
    disabled={!designer.canPrint}
    aria-disabled={isConnecting || designer.job !== null}
    onclick={() => designer.toggleConnection()}
  >
    {designer.connection === 'connected' ? 'Disconnect' : 'Connect printer'}
  </button>
  <!-- The progress changes many times, so a screen reader hears only the connection. -->
  <span id="port-status" role={designer.job ? undefined : 'status'}>{designer.printerText}</span>
  {#if designer.job}
    <progress max="100" value={designer.job.percent} aria-label="Data sent to the printer"
    ></progress>
  {/if}
  <span class="spacer"></span>
  <button
    id="print-btn"
    class="btn btn-accent"
    type="button"
    disabled={!designer.canPrint}
    aria-disabled={designer.job !== null}
    onclick={() => designer.askToPrint()}
  >
    Print…
  </button>
</div>

<!-- The two regions stay on the page, because a screen reader reads only a change in them. -->
<p id="message" class="message" role="status">
  {designer.message?.kind === 'info' ? designer.message.text : ''}
</p>
<div id="error" class="message problem" role="alert">
  {#if designer.message?.kind === 'error'}
    {designer.message.text}
    {#if designer.message.help}
      <button class="link" type="button" onclick={onhelp}>Read the help for connections</button>
    {/if}
  {/if}
</div>
