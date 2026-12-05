/** Keep the latest background update without clobbering an explicit user edit. */
export class PreviewEditState {
  private pending: string | undefined;
  private edited = false;

  begin(): void {
    this.pending = undefined;
    this.edited = false;
  }

  update(value: string): void {
    this.pending = value;
  }

  markEdited(): void {
    this.edited = true;
  }

  finish(): string | undefined {
    const latest = this.edited ? undefined : this.pending;
    this.begin();
    return latest;
  }
}
