/*
 * designer.svelte.ts — the state of the page and its actions.
 *
 * The components read this state. All text about the state is $derived, so it
 * cannot be old. Only the result of an action is a message, and the next action
 * clears it.
 */

import { connectionErrorText } from './connection-error';
import {
  activateStyle,
  COMMON_FONTS,
  canListFonts,
  fontFeatures,
  type InstalledFonts,
  listInstalledFonts,
  loadFontFile,
  mayListFonts,
  regularStyle,
} from './fonts';
import { type LabelArgs, MM_PER_DOT } from './label';
import {
  doPrintJob,
  errorMessage,
  errorName,
  LOST_MESSAGE,
  SerialTransport,
  waitUntilReady,
} from './printer';
import { imageDataToBytes, type Label, lengthProblem, makeLabel } from './raster';
import { defaultSettings, FIELDS, fieldProblem, SETTING_KEYS, toLabelArgs } from './settings';
import { loadLabel, saveLabel } from './store';

export interface LabelImage {
  id: number;
  name: string;
  url: string;
}

interface Message {
  kind: 'info' | 'error';
  text: string;
  /** The help dialog has more about this message. */
  help?: boolean;
}

const DEFAULT_FONT = 'Arial';

export const labelCentimeters = (labels: Label[]): string =>
  ((labels.reduce((sum, l) => sum + l.raster.height, 0) * MM_PER_DOT) / 10).toFixed(1);

export class Designer {
  // The label
  text = $state('');
  settings = $state(defaultSettings());
  images = $state<LabelImage[]>([]);
  separateImages = $state(false);

  // Fonts
  fontFamily = $state(DEFAULT_FONT);
  fontStyle = $state('');
  loadedFonts = $state<string[]>([]);
  installedFonts = $state.raw<InstalledFonts | null>(null);
  fontNote = $state('');
  ligatures = $state('');
  ligatureFeatures = $state<string[]>([]);
  /** The name that draws the label: a style, or a family if there is no style. */
  drawnFont = $state(DEFAULT_FONT);
  /** Changes with each loaded file, because two files can have the same name. */
  #fontRevision = $state(0);

  fontStyles = $derived(this.installedFonts?.get(this.fontFamily) ?? []);
  fontFamilies = $derived.by(() => {
    const listed = this.installedFonts ? [...this.installedFonts.keys()] : COMMON_FONTS;
    const known = listed.includes(this.fontFamily) || this.loadedFonts.includes(this.fontFamily);
    return known ? listed : [this.fontFamily, ...listed];
  });

  // Preview
  livePreview = $state(true);
  showRaster = $state(false);
  preview = $state.raw<Label[] | null>(null);
  previewError = $state('');
  /** The args of the preview, to compare with the args of the form. */
  #previewArgs = $state.raw<LabelArgs[] | null>(null);
  #previewRun = 0;

  // Printer
  readonly canPrint = SerialTransport.isSupported();
  connection = $state<'disconnected' | 'connecting' | 'connected'>('disconnected');
  job = $state<{ label: number; labels: number; percent: number } | null>(null);
  /** The labels that wait for the "Print" button of the print dialog. */
  labelsToPrint = $state.raw<Label[] | null>(null);
  #transport: SerialTransport | null = null;
  /** The close of the last connection. A port that still closes cannot open. */
  #closing: Promise<void> = Promise.resolve();
  #isBuilding = false;

  message = $state<Message | null>(null);
  log = $state<string[]>([]);

  isEmpty = $derived(!this.text && !this.images.length);

  settingsProblem = $derived.by(() => {
    for (const key of SETTING_KEYS) {
      const problem = fieldProblem(key, this.settings[key]);
      if (problem) return `${FIELDS[key].label}: ${problem}`;
    }
    return '';
  });

  /** The args of each label that a print makes. */
  labelArgs = $derived.by(() => {
    void this.#fontRevision;
    const urls = this.images.map((image) => image.url);
    const separate = this.separateImages && urls.length > 1;
    return (separate ? urls.map((url) => [url]) : [urls]).map((images) =>
      toLabelArgs(this.settings, {
        text: this.text,
        fontname: this.drawnFont,
        ligatures: this.ligatures,
        images,
      }),
    );
  });

  // With the live preview, a new picture comes in a moment, so the old one is not a problem.
  isPreviewOld = $derived(
    !this.livePreview && this.#previewArgs !== null && this.#previewArgs !== this.labelArgs,
  );

  labelProblem = $derived.by(() => {
    if (this.settingsProblem) return this.settingsProblem;
    if (this.isPreviewOld) return '';
    if (this.previewError) return this.previewError;
    return this.preview?.map(lengthProblem).find((problem) => problem !== null) ?? '';
  });

  labelInfo = $derived.by(() => {
    if (this.isEmpty) return 'Type some text or add an image.';
    if (this.isPreviewOld) return 'This preview is old. Click “Refresh preview”.';
    if (!this.preview) return '';
    const labels = this.preview;
    const count = labels.length > 1 ? `${labels.length} labels, ` : '';
    return `${count}${labelCentimeters(labels)} cm of tape`;
  });

  printerText = $derived.by(() => {
    if (this.job) {
      const { label, labels, percent } = this.job;
      const which = labels > 1 ? `label ${label} of ${labels}` : 'the label';
      return percent < 100 ? `Sending ${which}: ${percent}%` : `Printing ${which}…`;
    }
    if (this.connection === 'connecting') return 'Connecting… The first time can take 10 s.';
    return this.connection === 'connected' ? 'Connected' : 'Not connected';
  });

  constructor() {
    const saved = loadLabel();
    if (saved) {
      this.text = saved.text;
      this.settings = saved.settings;
      this.separateImages = saved.separateImages;
      this.fontFamily = saved.fontFamily || DEFAULT_FONT;
      this.fontStyle = saved.fontStyle;
      this.ligatures = saved.ligatures;
    }
  }

  save(): void {
    // A loaded font file is gone after a reload, so do not keep its name.
    const isLoaded = this.loadedFonts.includes(this.fontFamily);
    saveLabel({
      text: this.text,
      settings: $state.snapshot(this.settings),
      separateImages: this.separateImages,
      fontFamily: isLoaded ? '' : this.fontFamily,
      fontStyle: isLoaded ? '' : this.fontStyle,
      ligatures: isLoaded ? '' : this.ligatures,
    });
  }

  resetSettings(): void {
    this.settings = defaultSettings();
    this.separateImages = false;
    this.ligatures = '';
    this.#info(
      'All settings have their defaults. The text, the font and the images did not change.',
    );
  }

  addLog(line: string): void {
    this.log.push(line);
  }

  #info(text: string): void {
    this.message = { kind: 'info', text };
  }

  #error(text: string, help = false): void {
    this.message = { kind: 'error', text, help };
    this.addLog(`ERROR: ${text}`);
  }

  // Fonts ---------------------------------------------------------------------

  async startFonts(): Promise<void> {
    await this.#applyFont();
    if (!canListFonts()) {
      this.fontNote = 'This browser cannot list your installed fonts. You can load a font file.';
    } else if (await mayListFonts()) {
      await this.listFonts();
    } else {
      this.fontNote = 'Click the font list to add your installed fonts.';
    }
  }

  async listFonts(): Promise<void> {
    this.fontNote = 'Reading the installed fonts…';
    try {
      const fonts = await listInstalledFonts();
      this.installedFonts = fonts;
      const isKnown = fonts.has(this.fontFamily) || this.loadedFonts.includes(this.fontFamily);
      if (!isKnown) this.fontFamily = [...fonts.keys()][0] ?? DEFAULT_FONT;
      const styles = fonts.get(this.fontFamily) ?? [];
      const keepsStyle = styles.some((s) => s.postscriptName === this.fontStyle);
      if (!keepsStyle) this.fontStyle = regularStyle(styles);
      this.fontNote = `Your ${fonts.size} installed fonts are in the list.`;
      await this.#applyFont();
    } catch (e) {
      this.fontNote = `The font list failed: ${errorMessage(e)}`;
    }
  }

  async selectFont(family: string): Promise<void> {
    this.fontFamily = family;
    await this.selectStyle(regularStyle(this.fontStyles));
  }

  async selectStyle(postscriptName: string): Promise<void> {
    this.fontStyle = postscriptName;
    await this.#applyFont();
  }

  async addFontFile(file: File): Promise<void> {
    try {
      const family = await loadFontFile(file);
      if (!this.loadedFonts.includes(family)) this.loadedFonts.push(family);
      this.fontFamily = family;
      this.fontStyle = '';
      this.#fontRevision++;
      this.fontNote = `Loaded ${file.name}`;
      await this.#applyFont();
    } catch {
      this.fontNote = `${file.name} is not a font that the browser can read.`;
    }
  }

  async #applyFont(): Promise<void> {
    const { fontFamily: family, fontStyle: style } = this;
    try {
      if (style) await activateStyle(style);
    } catch (e) {
      this.fontNote = `The font style failed: ${errorMessage(e)}`;
      return;
    }
    // During an await, the user can select a different font.
    const isOld = () => style !== this.fontStyle || family !== this.fontFamily;
    if (isOld()) return;
    this.drawnFont = style || family;
    const { features, isComplete } = await fontFeatures(
      family,
      this.fontStyles.find((s) => s.postscriptName === style),
    );
    if (isOld()) return;
    if (this.ligatures && !features.includes(this.ligatures)) {
      // After a reload the page cannot read the font file yet, so keep the feature.
      if (isComplete) this.ligatures = '';
      else features.push(this.ligatures);
    }
    this.ligatureFeatures = features;
  }

  // Images --------------------------------------------------------------------

  #nextImageId = 1;

  async addImages(files: File[]): Promise<void> {
    this.message = null;
    const bad: string[] = [];
    for (const file of files) {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.src = url;
      try {
        await image.decode();
        this.images.push({ id: this.#nextImageId++, name: file.name, url });
      } catch {
        URL.revokeObjectURL(url);
        bad.push(file.name);
      }
    }
    if (bad.length) this.#error(`The browser cannot read this image: ${bad.join(', ')}`);
  }

  removeImage(id: number): void {
    const index = this.images.findIndex((image) => image.id === id);
    const [image] = index < 0 ? [] : this.images.splice(index, 1);
    if (image) URL.revokeObjectURL(image.url);
  }

  // Preview -------------------------------------------------------------------

  #labelError(e: unknown): string {
    let text = errorMessage(e) ?? String(e);
    for (const { url, name } of this.images) text = text.replaceAll(url, name);
    return text;
  }

  async renderPreview(): Promise<void> {
    const run = ++this.#previewRun;
    const args = this.labelArgs;
    if (this.isEmpty || this.settingsProblem) {
      this.#previewArgs = args;
      this.preview = null;
      this.previewError = '';
      return;
    }
    try {
      const labels = await Promise.all(args.map(makeLabel));
      if (run !== this.#previewRun) return;
      this.#previewArgs = args;
      this.preview = labels;
      this.previewError = '';
    } catch (e) {
      if (run !== this.#previewRun) return;
      this.#previewArgs = args;
      this.preview = null;
      this.previewError = this.#labelError(e);
    }
  }

  // Printer -------------------------------------------------------------------

  async toggleConnection(): Promise<void> {
    if (this.connection === 'connecting') return;
    if (this.connection === 'disconnected') return this.#connect();
    if (this.job) {
      this.#error('A print is in progress. Disconnect after it.');
      return;
    }
    this.message = null;
    await this.#closeTransport();
    this.addLog('=> Printer disconnected.');
  }

  async #connect(): Promise<void> {
    this.message = null;
    this.connection = 'connecting';
    this.addLog('=> Connect: choose the printer in the browser dialog...');
    let started: number | null = null;
    let bluetooth = false;
    const seconds = () => (started === null ? null : (performance.now() - started) / 1000);
    try {
      const port = await SerialTransport.requestPort();
      bluetooth = Boolean(port.getInfo().bluetoothServiceClassId);
      await this.#closing;
      const transport = new SerialTransport(port);
      this.addLog(`=> Connecting over ${bluetooth ? 'direct Bluetooth' : 'serial port'}...`);
      started = performance.now();
      await transport.open(9600, (attempt) => {
        this.addLog(`=> Attempt ${attempt} failed, retrying while the Bluetooth link is up...`);
        // Not known yet: does this tell a printer that is off from a stuck connection?
        this.addLog(`   port.connected is ${port.connected}`);
      });
      transport.onLost = () => this.#connectionLost();
      this.#transport = transport;
      this.connection = 'connected';
      this.addLog(`=> Printer connected in ${seconds()?.toFixed(1)} s.`);
    } catch (error) {
      this.connection = 'disconnected';
      if (errorName(error) === 'NotFoundError') this.#info('You did not select a printer.');
      else this.#error(connectionErrorText({ error, seconds: seconds(), bluetooth }), true);
    }
  }

  async #closeTransport(): Promise<void> {
    const transport = this.#transport;
    this.#transport = null;
    this.connection = 'disconnected';
    if (transport) this.#closing = transport.close();
    await this.#closing;
  }

  #connectionLost(): void {
    // During a print, the job gives the error.
    if (!this.job) this.#error(LOST_MESSAGE);
    void this.#closeTransport();
  }

  /** Builds the labels and opens the print dialog. */
  async askToPrint(): Promise<void> {
    if (this.labelsToPrint || this.#isBuilding) return;
    if (this.job) {
      this.#error('A print is in progress. Wait until it ends.');
      return;
    }
    this.message = null;
    if (this.connection !== 'connected') {
      this.#error('Connect the printer first.');
      return;
    }
    if (this.isEmpty) {
      this.#error('The label is empty. Type some text or add an image.');
      return;
    }
    if (this.settingsProblem) {
      this.#error(this.settingsProblem);
      return;
    }
    this.#isBuilding = true;
    try {
      const labels = await Promise.all(this.labelArgs.map(makeLabel));
      const problem = labels.map(lengthProblem).find((p) => p !== null);
      if (problem) this.#error(problem);
      else this.labelsToPrint = labels;
    } catch (e) {
      this.#error(this.#labelError(e));
    } finally {
      this.#isBuilding = false;
    }
  }

  async print(labels: Label[]): Promise<void> {
    const transport = this.#transport;
    if (this.job) return;
    if (!transport) {
      this.#error('Connect the printer first.');
      return;
    }
    const count = labels.length;
    let printed = 0;
    this.job = { label: 1, labels: count, percent: 0 };
    try {
      for (const { args, raster } of labels) {
        this.job = { label: printed + 1, labels: count, percent: 0 };
        if (printed) await waitUntilReady(transport);
        await doPrintJob(
          transport,
          args,
          imageDataToBytes(raster),
          (line) => this.addLog(line),
          (sent, all) => {
            const percent = Math.floor((sent / all) * 100);
            if (this.job && this.job.percent !== percent) this.job.percent = percent;
          },
        );
        printed++;
      }
      if (labels.some((label) => label.args.no_print)) {
        this.#info('The test is complete. The printer got the label and printed nothing.');
      } else {
        this.#info(count > 1 ? `${count} labels printed.` : 'The label printed.');
      }
    } catch (e) {
      const where = count > 1 ? `The print stopped at label ${printed + 1} of ${count}. ` : '';
      this.#error(where + (errorMessage(e) ?? String(e)));
    } finally {
      this.job = null;
    }
  }

  // Output --------------------------------------------------------------------

  async copyLog(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.log.join('\n'));
      this.#info('The output is in the clipboard.');
    } catch {
      this.#error('The copy failed. Select the text in the output.');
    }
  }
}
