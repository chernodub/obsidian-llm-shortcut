import { App, Modal, Platform, setIcon } from "obsidian";
import { logger } from "../../logger";
import { showErrorNotification } from "../user-notifications";
import "./prompt-modal.css";

const MODAL_CLASS = "llm-shortcut-prompt-modal";

export class CustomPromptModal extends Modal {
  private textareaEl: HTMLTextAreaElement | null = null;
  private submitButton: HTMLButtonElement | null = null;

  constructor(
    app: App,
    private readonly handler: (text: string) => Promise<void>,
    private readonly heading: string = "LLM Shortcut",
    private readonly recentPrompts: readonly string[] = [],
  ) {
    super(app);
    this.setTitle(this.heading);
  }

  override onOpen() {
    const { contentEl } = this;

    contentEl.empty();
    this.modalEl.addClass(MODAL_CLASS);

    this.createForm(contentEl);
    if (this.recentPrompts.length > 0) this.createHistoryList(contentEl);
    this.createFooter(contentEl);
  }

  private createHistoryList(contentEl: HTMLElement) {
    const section = contentEl.createDiv({ cls: "llm-shortcut-history" });
    const header = section.createDiv({ cls: "llm-shortcut-history-header" });
    header.createEl("h3", { text: "Recent prompts" });
    const hint = "↑ ↓ to browse · Enter to use";
    if (!Platform.isMobile) header.createSpan({ text: hint });

    const list = section.createDiv({
      cls: "llm-shortcut-history-list",
      attr: {
        role: "listbox",
        "aria-label": "Recent prompts",
        "aria-description":
          "Use the arrow keys to browse. Press Enter to edit a prompt.",
      },
    });
    let activeOption: HTMLButtonElement;
    const options: HTMLButtonElement[] = this.recentPrompts.map(
      (prompt, index) => {
        const option = list.createEl("button", {
          attr: {
            type: "button",
            role: "option",
            "aria-selected": index === 0,
          },
        });
        option.tabIndex = index === 0 ? 0 : -1;
        if (index === 0) activeOption = option;
        option.createSpan({ cls: "llm-shortcut-history-text", text: prompt });
        setIcon(
          option.createSpan({ attr: { "aria-hidden": "true" } }),
          "corner-up-left",
        );
        option.addEventListener("focus", () => {
          activeOption.tabIndex = -1;
          activeOption.setAttribute("aria-selected", "false");
          activeOption = option;
          option.tabIndex = 0;
          option.setAttribute("aria-selected", "true");
        });
        option.addEventListener("keydown", (evt) => {
          let nextIndex: number;
          switch (evt.key) {
            case "Enter":
            case " ":
              evt.preventDefault();
              evt.stopPropagation();
              option.click();
              return;
            case "ArrowUp":
              nextIndex = index - 1;
              break;
            case "ArrowDown":
              nextIndex = index + 1;
              break;
            case "Home":
              nextIndex = 0;
              break;
            case "End":
              nextIndex = options.length - 1;
              break;
            default:
              return;
          }
          evt.preventDefault();
          evt.stopPropagation();
          options[nextIndex]?.focus();
        });
        option.addEventListener("click", () => {
          if (!this.textareaEl) return;
          this.textareaEl.value = prompt;
          this.textareaEl.focus();
          this.textareaEl.setSelectionRange(prompt.length, prompt.length);
        });
        return option;
      },
    );
  }

  private createFooter(contentEl: HTMLElement) {
    const buttonContainer = contentEl.createDiv({
      cls: "modal-button-container",
    });

    const cancelButton = buttonContainer.createEl("button", {
      text: "Cancel",
      attr: { type: "button" },
    });
    cancelButton.addEventListener("click", () => {
      this.close();
    });

    this.submitButton = buttonContainer.createEl("button", {
      text: "Submit",
      cls: "mod-cta",
      attr: { type: "button" },
    });
    if (!Platform.isMobile) {
      this.submitButton.createSpan({
        cls: "llm-shortcut-submit-shortcut",
        text: Platform.isMacOS ? "⌘ Enter" : "Ctrl+Enter",
        attr: { "aria-hidden": "true" },
      });
      this.submitButton.setAttribute(
        "aria-label",
        `Submit (${Platform.isMacOS ? "Command" : "Control"}+Enter)`,
      );
    }
    this.submitButton.addEventListener("click", () => {
      void this.handleSubmit();
    });
  }

  private createForm(contentEl: HTMLElement) {
    this.textareaEl = contentEl.createEl("textarea", {
      attr: {
        "aria-label": this.heading,
        placeholder: "Enter your prompt here...",
        rows: 8,
      },
    });
    this.textareaEl.addEventListener("keydown", this.handleTextareaKeydown);
    if (!Platform.isMobile || this.recentPrompts.length === 0) {
      this.textareaEl.focus();
    }
  }

  override onClose() {
    const { contentEl } = this;

    if (this.textareaEl) {
      this.textareaEl.removeEventListener(
        "keydown",
        this.handleTextareaKeydown,
      );
    }

    contentEl.empty();
    this.modalEl.removeClass(MODAL_CLASS);
    this.textareaEl = null;
    this.submitButton = null;
  }

  private handleTextareaKeydown = (evt: KeyboardEvent) => {
    if (evt.key === "Enter" && (evt.ctrlKey || evt.metaKey)) {
      evt.preventDefault();
      void this.handleSubmit();
    } else if (evt.key === "Escape") {
      evt.preventDefault();
      this.close();
    }
  };

  private async handleSubmit() {
    const userPrompt = this.textareaEl?.value.trim();

    if (!userPrompt || this.submitButton?.disabled) {
      return;
    }

    if (this.submitButton) {
      this.submitButton.disabled = true;
    }

    this.close();

    try {
      await this.handler(userPrompt);
    } catch (error) {
      showErrorNotification({
        title: "Could not run the custom prompt",
        message: error instanceof Error ? error.message : "Unknown error",
      });
      logger.error("Unexpected error in custom prompt modal:", error);
    }
  }
}
