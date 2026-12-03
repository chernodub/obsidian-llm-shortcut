import { App, Modal, Setting } from "obsidian";

class DeletePresetModal extends Modal {
  private confirmed = false;

  constructor(
    app: App,
    private readonly presetName: string,
    private readonly resolve: (confirmed: boolean) => void,
  ) {
    super(app);
  }

  override onOpen(): void {
    this.setTitle(`Delete preset "${this.presetName}"?`);
    new Setting(this.contentEl)
      .addButton((button) =>
        button.setButtonText("Cancel").onClick(() => this.close()),
      )
      .addButton((button) =>
        button
          .setButtonText("Delete")
          .setWarning()
          .onClick(() => {
            this.confirmed = true;
            this.close();
          }),
      );
  }

  override onClose(): void {
    this.resolve(this.confirmed);
  }
}

export function confirmPresetDeletion(
  app: App,
  presetName: string,
): Promise<boolean> {
  return new Promise((resolve) =>
    new DeletePresetModal(app, presetName, resolve).open(),
  );
}
