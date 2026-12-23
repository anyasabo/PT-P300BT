<script lang="ts">
  import Controls from './components/Controls.svelte';
  import HelpDialog from './components/HelpDialog.svelte';
  import Output from './components/Output.svelte';
  import Preview from './components/Preview.svelte';
  import PrintDialog from './components/PrintDialog.svelte';
  import PrinterBar from './components/PrinterBar.svelte';
  import { Designer } from './designer.svelte';

  const PREVIEW_DELAY_MS = 150;

  const designer = new Designer();
  let help: HelpDialog;

  designer.addLog('PT-P300BT Label Designer (web) ready.');
  void designer.startFonts();

  // Live preview: draw after the last change.
  $effect(() => {
    void designer.labelArgs;
    if (!designer.livePreview) return;
    const timer = setTimeout(() => designer.renderPreview(), PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
  });

  $effect(() => designer.save());

  function onkeydown(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key === 'p') {
      event.preventDefault();
      void designer.askToPrint();
    }
  }

  // A reload closes the connection, and the printer then has only a part of the label.
  function onbeforeunload(event: BeforeUnloadEvent) {
    if (designer.job) event.preventDefault();
  }
</script>

<svelte:window {onkeydown} {onbeforeunload} />

<header class="app-header">
  <h1>PT-P300BT Label Designer</h1>
  <nav aria-label="Help and source">
    <button id="help-btn" class="btn btn-ghost" type="button" onclick={() => help.open()}>
      Help
    </button>
    <a class="btn btn-ghost" href="https://github.com/anyasabo/PT-P300BT">GitHub</a>
  </nav>
</header>

{#if !designer.canPrint}
  <p id="support-banner" class="banner">
    <strong>This browser cannot print.</strong>
    It has no Web Serial, which the page needs to reach the printer. Use Chrome or Edge on a computer.
    You can design a label here and save it as an image.
  </p>
{/if}

<main class="layout">
  <Controls {designer} />
  <section class="panel preview" aria-label="Preview and print">
    <Preview {designer} />
    <PrinterBar {designer} onhelp={() => help.open()} />
    <Output {designer} />
  </section>
</main>

<PrintDialog {designer} />
<HelpDialog bind:this={help} />
