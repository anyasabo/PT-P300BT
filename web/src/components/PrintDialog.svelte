<script lang="ts">
  import { type Designer, labelCentimeters } from '../designer.svelte';

  let { designer }: { designer: Designer } = $props();
  let dialog: HTMLDialogElement;

  // The printer feeds 2.5 cm of empty tape before each label.
  const WASTE_CM = 2.5;
  const LONG_JOB_CM = 50;

  const labels = $derived(designer.labelsToPrint);
  const count = $derived(labels?.length ?? 0);
  const centimeters = $derived(Number(labels ? labelCentimeters(labels) : 0) + count * WASTE_CM);
  const isTest = $derived(designer.settings.no_print);
  const tapeWidth = $derived(designer.settings.tape_width ?? 12);

  $effect(() => {
    if (labels && !dialog.open) dialog.showModal();
  });

  function answer() {
    const accepted = dialog.returnValue === 'print' ? labels : null;
    dialog.returnValue = '';
    designer.labelsToPrint = null;
    if (accepted) void designer.print(accepted);
  }
</script>

<dialog id="print-dialog" aria-labelledby="print-title" bind:this={dialog} onclose={answer}>
  <form method="dialog">
    <h2 id="print-title">
      {isTest ? 'Send a test?' : count > 1 ? `Print ${count} labels?` : 'Print the label?'}
    </h2>
    {#if labels}
      <p>
        {#if isTest}
          The printer gets the data and prints nothing. “Test without a print” is on.
        {:else}
          Length: {labelCentimeters(labels)} cm. With the empty tape at the start of each label, this
          uses approximately {centimeters.toFixed(1)} cm of tape that is {tapeWidth} mm wide.
        {/if}
      </p>
      {#if !isTest && centimeters >= LONG_JOB_CM}
        <p id="long-job">
          <strong>This is a long job.</strong>
          Look at the cassette first. The printer cannot tell the page how much tape is left.
        </p>
      {/if}
    {/if}
    <div class="row end">
      <button class="btn btn-ghost" type="submit" value="cancel">Cancel</button>
      <button id="print-confirm" class="btn btn-accent" type="submit" value="print">
        {isTest ? 'Send' : 'Print'}
      </button>
    </div>
  </form>
</dialog>
