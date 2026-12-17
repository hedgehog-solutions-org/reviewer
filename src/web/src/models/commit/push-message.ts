class PushMessage {
  static readonly MOST = 500;

  static sent(text: string): string | undefined {
    const said = text.trim();

    return said === '' ? undefined : said;
  }
}

export default PushMessage;
