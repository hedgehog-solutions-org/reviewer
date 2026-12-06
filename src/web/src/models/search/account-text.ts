class AccountText {
  static readonly MOST = 24;

  static short(email: string, most = AccountText.MOST): string {
    if (email.length <= most) {
      return email;
    }

    const at = email.lastIndexOf('@');

    if (at < 0) {
      return `${email.slice(0, most - 1)}…`;
    }

    const keep = Math.max(3, most - (email.length - at - 1) - 2);

    return `${email.slice(0, Math.min(keep, at))}…${email.slice(at)}`;
  }

  static of(name: string, email: string | null | undefined, most?: number): string {
    return email ? `${name} (${AccountText.short(email, most)})` : name;
  }
}

export default AccountText;
