const copyByCommand = (text: string): boolean => {
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  const focused = document.activeElement;

  try {
    document.body.append(field);
    field.select();

    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();

    if (focused instanceof HTMLElement) {
      focused.focus();
    }
  }
};

// WHY: the desktop shell's window may refuse the clipboard, so the old copy command stands in.
const copyText = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);

    return true;
  } catch {
    return copyByCommand(text);
  }
};

export default copyText;
