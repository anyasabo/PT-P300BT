<!-- One field of the settings table, with its hint and its error. -->
<script lang="ts">
  import type { Designer } from '../designer.svelte';
  import { FIELDS, type Field, fieldProblem, type SettingKey } from '../settings';

  let { designer, key }: { designer: Designer; key: SettingKey } = $props();

  // A key does not change during the life of a field.
  const field: Field = $derived(FIELDS[key]);
  const problem = $derived(fieldProblem(key, designer.settings[key]));
  const describedBy = $derived(
    [problem && `${key}-problem`, field.hint && `${key}-hint`].filter(Boolean).join(' ') ||
      undefined,
  );
  // The table gives the type of each key, but TypeScript cannot join the two here.
  const values = $derived(designer.settings as Record<SettingKey, never>);
</script>

<div class={['field', { check: field.type === 'check' }]}>
  {#if field.type === 'check'}
    <label>
      <input type="checkbox" id={key} aria-describedby={describedBy} bind:checked={values[key]}>
      {field.label}
    </label>
  {:else}
    <label for={key}>{field.label}</label>
    {#if field.type === 'number'}
      <input
        type="number"
        id={key}
        min={field.min}
        max={field.max}
        step={field.step}
        placeholder={String(field.default)}
        aria-invalid={problem ? 'true' : undefined}
        aria-describedby={describedBy}
        bind:value={values[key]}
      >
    {:else}
      <input
        type="text"
        id={key}
        autocomplete="off"
        spellcheck="false"
        aria-invalid={problem ? 'true' : undefined}
        aria-describedby={describedBy}
        bind:value={values[key]}
      >
    {/if}
  {/if}
  {#if problem}
    <p id="{key}-problem" class="problem">{problem}</p>
  {/if}
  {#if field.hint}
    <p id="{key}-hint" class="hint">{field.hint}</p>
  {/if}
</div>
