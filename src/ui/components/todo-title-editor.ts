/** Let a title wrap visually while keeping it on one Markdown task line. */
export function configureTodoTitleEditor(title: HTMLTextAreaElement): void {
  const sizing = title.parentElement!.createSpan({ cls: "echoink-todo-title-editor" });
  title.replaceWith(sizing);
  sizing.append(title);
  title.rows = 1;
  title.enterKeyHint = "done";

  const updateSize = () => { sizing.dataset.value = title.value; };
  updateSize();
  title.addEventListener("input", () => {
    const value = title.value.replace(/\n/g, " ");
    if (value !== title.value) {
      const { selectionStart, selectionEnd, selectionDirection } = title;
      title.value = value;
      title.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
    }
    updateSize();
  }, { capture: true });
  title.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    title.blur();
  });
  title.addEventListener("beforeinput", event => {
    if (event.isComposing || (event.inputType !== "insertLineBreak" && event.inputType !== "insertParagraph")) return;
    event.preventDefault();
    title.blur();
  });
}
