<!-- The help for users of the page. web/README.md links here and does not repeat it. -->
<script lang="ts">
  let dialog: HTMLDialogElement;

  export function open() {
    dialog.showModal();
  }
</script>

<dialog id="help-dialog" class="help" aria-labelledby="help-title" bind:this={dialog}>
  <form method="dialog" class="help-header">
    <h2 id="help-title">Help</h2>
    <button class="btn btn-ghost" type="submit">Close</button>
  </form>

  <h3>Print your first label</h3>
  <ol>
    <li>Open this page in Chrome or Edge on a computer.</li>
    <li>
      Turn on the printer. Pair it in the Bluetooth settings of your computer. You do not need to
      click Connect there.
    </li>
    <li>
      Click <strong>Connect printer</strong> and select the PT-P300BT. On a Mac, select the entry
      that does not start with “cu.”.
    </li>
    <li>Type the text, or add an image. The preview shows the dots that print.</li>
    <li>Click <strong>Print…</strong> and look at the length. Then click <strong>Print</strong>.</li>
  </ol>

  <h3>Connection</h3>
  <h4>Which browsers can print?</h4>
  <p>
    Chrome and Edge on a computer. Other browsers show the preview and save the label as an image,
    but most of them cannot reach the printer.
  </p>
  <h4>Why does the first connection take so long?</h4>
  <p>
    On a Mac, the first Bluetooth attempt can fail after 10 seconds. The page then tries again by
    itself, and that attempt is fast.
  </p>
  <h4>The connection fails each time.</h4>
  <p>
    Make sure that the printer is on, because it turns itself off when idle. If it is on, quit the
    browser fully (Cmd+Q on a Mac) and open it again. The browser can keep an old connection, and a
    restart of the printer does not remove it.
  </p>

  <h3>Labels</h3>
  <h4>How do I print an image?</h4>
  <p>
    Open <strong>Images</strong> and click <strong>Add images…</strong>. The images print to the left
    of the text, on the same label. To get one label for each image, turn on “Print each image as its
    own label”. The page removes a light border and changes the image to the height of the tape. An image that is 64 dots high and has no light border prints dot for dot.
  </p>
  <h4>The label is too long.</h4>
  <p>
    One label can have a length of 499 mm. All images and the text join into one label. Remove some of
    them, or print each image as its own label.
  </p>
  <h4>How do I use my own fonts?</h4>
  <p>
    In Chrome and Edge, click <strong>List installed fonts</strong> and allow the permission. In all
    browsers, <strong>Load font file…</strong> adds a font until you close or reload the page.
  </p>
  <h4>How can I test and use no tape?</h4>
  <p>
    Open <strong>Printer options</strong> and turn on “Test without a print”. The printer gets the
    label and does not print it.
  </p>
  <h4>What does the page keep?</h4>
  <p>
    The browser keeps the text and the settings on this computer. It does not keep images. The page
    sends no label, font or image to a server.
  </p>

  <h3>Other tools</h3>
  <p>
    The <a href="https://github.com/anyasabo/PT-P300BT">GitHub repository</a> has the source of this
    page, a command line tool for scripts and many labels, and a desktop program. The project started
    as <a href="https://github.com/Ircama/PT-P300BT">Ircama/PT-P300BT</a>.
  </p>
</dialog>
