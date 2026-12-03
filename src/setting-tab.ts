import {
  App,
  ButtonComponent,
  DropdownComponent,
  Notice,
  Platform,
  PluginSettingTab,
  requireApiVersion,
  Setting,
} from "obsidian";
import { mapLlmErrorToReadable } from "./llm/error-handler";
import {
  getProviderModels,
  parseModelReasoningSupportFromModels,
  type ModelReasoningSupport,
  type ProviderModelsResult,
} from "./llm/get-model-reasoning-support";
import { isReasoningEffort, REASONING_EFFORTS } from "./llm/reasoning-effort";
import {
  findLocalOllamaModel,
  OLLAMA_BASE_URL,
  OLLAMA_STARTER_MODEL,
  OLLAMA_URL,
} from "./llm/ollama";
import LlmShortcutPlugin from "./main";
import { PROMPT_OPTION_DEFINITIONS } from "./prompt/prompt-option-registry";
import { createProviderPreset } from "./settings";
import styles from "./setting-tab.module.css";
import { showErrorNotification } from "./ui/user-notifications";
import { confirmPresetDeletion } from "./ui/confirm-preset-deletion";
import { AbortError } from "./utils/abort-error";
import { obsidianFetchAdapter } from "./utils/obsidian/obsidian-fetch-adapter";

const CONNECT_TO_OLLAMA = "Connect to Ollama";

interface SettingsGroup {
  type: "group";
  heading: string;
  items: SettingsRow[];
}

interface SettingsRow {
  name: string;
  desc: string;
  render(setting: Setting): void;
}

export class SettingTab extends PluginSettingTab {
  private plugin: LlmShortcutPlugin;
  private cancelRefreshTimer: (() => void) | undefined;
  private reasoningSupportLookupId = 0;
  private presetTestAbortController: AbortController | undefined;

  constructor(app: App, plugin: LlmShortcutPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  override display(): void {
    this.renderLegacySettings();
  }

  private renderLegacySettings(): void {
    this.containerEl.empty();
    for (const group of this.getSettingDefinitions()) {
      new Setting(this.containerEl).setName(group.heading).setHeading();
      for (const row of group.items) {
        row.render(
          new Setting(this.containerEl).setName(row.name).setDesc(row.desc),
        );
      }
    }
  }

  private refreshPresetControls(): void {
    this.clearPendingRequests();
    if (requireApiVersion("1.13.0")) {
      this.update();
    } else {
      this.renderLegacySettings();
    }
  }

  override getSettingDefinitions(): SettingsGroup[] {
    const reasoningControl: {
      setting?: Setting;
      dropdown?: DropdownComponent;
    } = {};
    let modelDatalist: HTMLDataListElement | undefined;
    const modelControl: { setting?: Setting } = {};
    let providerModelsResult: ProviderModelsResult | undefined;

    const applyProviderModels = async (
      result: ProviderModelsResult,
      clearUnsupportedEffort: boolean,
    ) => {
      const { setting, dropdown } = reasoningControl;
      const modelSetting = modelControl.setting;
      if (!modelSetting || !setting || !dropdown || !modelDatalist) return;

      this.showModelCatalogStatus(
        modelSetting,
        result,
        this.plugin.currentPreset.model,
      );
      const support: ModelReasoningSupport = !this.plugin.currentPreset.model
        ? { status: "unknown", reason: "invalid-config" }
        : result.status === "success"
          ? parseModelReasoningSupportFromModels(
              result.models,
              this.plugin.currentPreset.model,
            )
          : result;
      const shouldClearEffort = this.showReasoningSupport(
        setting,
        dropdown,
        support,
      );
      if (shouldClearEffort && clearUnsupportedEffort) {
        this.plugin.currentPreset.reasoningEffort = undefined;
        dropdown.setValue("");
        await this.saveSettings();
      }
    };

    const refreshProviderModels = async () => {
      const { setting, dropdown } = reasoningControl;
      const modelSetting = modelControl.setting;
      if (!modelSetting || !setting || !dropdown || !modelDatalist) return;

      const currentLookupId = ++this.reasoningSupportLookupId;
      const lookupConfig = {
        apiKey: this.plugin.currentPreset.apiKey,
        baseUrl: this.plugin.currentPreset.providerUrl,
      };
      this.showModelCatalogStatus(modelSetting, undefined);
      this.showReasoningSupport(setting, dropdown, undefined);
      const result = await getProviderModels({
        ...lookupConfig,
        fetch: obsidianFetchAdapter,
      });
      if (
        currentLookupId !== this.reasoningSupportLookupId ||
        lookupConfig.apiKey !== this.plugin.currentPreset.apiKey ||
        lookupConfig.baseUrl !== this.plugin.currentPreset.providerUrl
      ) {
        return;
      }

      providerModelsResult = result;
      this.setModelSuggestions(
        modelDatalist,
        result.status === "success" ? result.models.map(({ id }) => id) : [],
      );
      await applyProviderModels(result, true);
    };

    const scheduleProviderModelsRefresh = () => {
      this.reasoningSupportLookupId += 1;
      providerModelsResult = undefined;
      if (modelDatalist) this.setModelSuggestions(modelDatalist, []);
      const modelSetting = modelControl.setting;
      const { setting, dropdown } = reasoningControl;
      if (modelSetting) this.showModelCatalogStatus(modelSetting, undefined);
      if (setting && dropdown) {
        this.showReasoningSupport(setting, dropdown, undefined);
      }
      this.cancelRefreshTimer?.();
      const win = this.containerEl.win;
      const timer = win.setTimeout(() => {
        this.cancelRefreshTimer = undefined;
        void refreshProviderModels();
      }, 500);
      this.cancelRefreshTimer = () => win.clearTimeout(timer);
    };

    let presetDropdown: DropdownComponent | undefined;

    const localOllama: SettingsRow = {
      name: "Local AI with Ollama",
      desc: "Connect to Ollama on this computer and select an installed chat model.",
      render: (setting) => {
        setting.addButton((button) =>
          button
            .setButtonText(CONNECT_TO_OLLAMA)
            .onClick(() => this.connectToOllama(setting, button)),
        );
      },
    };

    const currentPreset: SettingsRow = {
      name: "Current preset",
      desc: "Commands send your prompt and, by default, the entire active note to this provider. Set both context sizes to 0 to send only the selected note text.",
      render: (setting) => {
        setting
          .addDropdown((dropdown) => {
            presetDropdown = dropdown;
            for (const preset of this.plugin.settings.presets) {
              dropdown.addOption(preset.id, preset.name);
            }
            dropdown
              .setValue(this.plugin.settings.currentPresetId)
              .onChange(async (value) => {
                this.plugin.settings.currentPresetId = value;
                this.refreshPresetControls();
                await this.saveSettings();
              });
          })
          .addExtraButton((button) =>
            button
              .setIcon("plus")
              .setTooltip("Add preset")
              .onClick(async () => {
                let presetNumber = 1;
                while (
                  this.plugin.settings.presets.some(
                    ({ name }) => name === `Preset ${presetNumber}`,
                  )
                ) {
                  presetNumber += 1;
                }
                const preset = createProviderPreset(`Preset ${presetNumber}`);
                this.plugin.settings.presets.push(preset);
                this.plugin.settings.currentPresetId = preset.id;
                this.refreshPresetControls();
                await this.saveSettings();
              }),
          )
          .addExtraButton((button) =>
            button
              .setIcon("trash-2")
              .setTooltip("Delete current preset")
              .setDisabled(this.plugin.settings.presets.length === 1)
              .onClick(async () => {
                const preset = this.plugin.currentPreset;
                if (!(await confirmPresetDeletion(this.app, preset.name)))
                  return;
                if (
                  this.plugin.settings.presets.length === 1 ||
                  this.plugin.settings.currentPresetId !== preset.id
                )
                  return;
                this.plugin.settings.presets =
                  this.plugin.settings.presets.filter(
                    ({ id }) => id !== preset.id,
                  );
                this.plugin.settings.currentPresetId =
                  this.plugin.settings.presets[0]!.id;
                this.refreshPresetControls();
                await this.saveSettings();
              }),
          );
      },
    };

    const presetName: SettingsRow = {
      name: "Preset name",
      desc: "A label used only in this plugin's settings.",
      render: (setting) => {
        setting.addText((text) =>
          text
            .setValue(this.plugin.currentPreset.name)
            .onChange(async (value) => {
              this.plugin.currentPreset.name = value || "Untitled preset";
              const option = Array.from(
                presetDropdown?.selectEl.options ?? [],
              ).find(({ value }) => value === this.plugin.currentPreset.id);
              if (option) option.text = this.plugin.currentPreset.name;
              await this.saveSettings();
            })
            .setPlaceholder("Preset name"),
        );
      },
    };

    const apiKey: SettingsRow = {
      name: "🔑 API key",
      desc: "The plugin saves this key in plain text in its data.json file inside the vault's configuration folder.",
      render: (setting) => {
        setting.addText((text) => {
          text
            .setValue(this.plugin.currentPreset.apiKey)
            .onChange(async (value) => {
              this.plugin.currentPreset.apiKey = value;
              scheduleProviderModelsRefresh();
              await this.saveSettings();
            });
          text.inputEl.type = "password";
          text.inputEl.placeholder = "Enter your provider's API key";
        });
      },
    };

    const baseUrl: SettingsRow = {
      name: "🌐 Base URL",
      desc: "The plugin fetches the model list from this address when you open settings, switch presets, or edit the URL or key. With a blank URL, prompts and preset tests go to OpenAI.",
      render: (setting) => {
        setting.addText((text) =>
          text
            .setValue(this.plugin.currentPreset.providerUrl)
            .onChange(async (value) => {
              this.plugin.currentPreset.providerUrl = value;
              scheduleProviderModelsRefresh();
              await this.saveSettings();
            })
            .setPlaceholder("https://api.openai.com/v1"),
        );
      },
    };

    const model: SettingsRow = {
      name: "🤖 Model name",
      desc: "The specific AI model to use (e.g., gpt-4, claude-3-sonnet, gemini-pro). Check your provider's model list.",
      render: (setting) => {
        modelControl.setting = setting;
        const suggestions = setting.controlEl.createEl("datalist");
        suggestions.id = "llm-shortcut-model-suggestions";
        modelDatalist = suggestions;
        setting.addText((text) => {
          text
            .setValue(this.plugin.currentPreset.model)
            .onChange(async (value) => {
              this.plugin.currentPreset.model = value;
              if (providerModelsResult) {
                await applyProviderModels(providerModelsResult, false);
              }
              await this.saveSettings();
            })
            .setPlaceholder("Enter a model ID");
          text.inputEl.setAttribute("list", suggestions.id);
          text.inputEl.setAttribute("autocomplete", "off");
          text.inputEl.addEventListener("change", () => {
            if (providerModelsResult) {
              void applyProviderModels(providerModelsResult, true);
            }
          });
        });
      },
    };

    const reasoningEffort: SettingsRow = {
      name: "🧠 Reasoning effort",
      desc: "The thinking level for reasoning models. Use provider default for models or providers that do not support this option.",
      render: (setting) => {
        reasoningControl.setting = setting;
        setting
          .addDropdown((dropdown) => {
            reasoningControl.dropdown = dropdown;
            this.setReasoningOptions(dropdown, REASONING_EFFORTS);

            dropdown
              .setValue(this.plugin.currentPreset.reasoningEffort ?? "")
              .onChange(async (value) => {
                this.plugin.currentPreset.reasoningEffort = isReasoningEffort(
                  value,
                )
                  ? value
                  : undefined;
                await this.saveSettings();
              });
          })
          .addExtraButton((button) =>
            button
              .setIcon("refresh-cw")
              .setTooltip("Refresh provider models")
              .onClick(refreshProviderModels),
          );
        void refreshProviderModels();
      },
    };

    const project: SettingsRow = {
      name: "📁 Project ID (optional)",
      desc: "Some providers require a project identifier for billing or organization purposes. Leave empty if not required.",
      render: (setting) => {
        setting.addText((text) =>
          text
            .setValue(this.plugin.currentPreset.project)
            .onChange(async (value) => {
              this.plugin.currentPreset.project = value;
              await this.saveSettings();
            })
            .setPlaceholder("Optional project ID"),
        );
      },
    };

    const testPreset: SettingsRow = {
      name: "Test current preset",
      desc: "Send the fixed prompt 'Reply only with OK.' to this provider.",
      render: (setting) => {
        setting.addButton((button) =>
          button.setButtonText("Test").onClick(async () => {
            this.presetTestAbortController?.abort();
            const abortController = new AbortController();
            this.presetTestAbortController = abortController;
            const presetName = this.plugin.currentPreset.name;
            button.setDisabled(true).setButtonText("Testing...");
            try {
              await this.plugin.testCurrentPreset(abortController.signal);
              new Notice(`Preset "${presetName}" responded successfully.`);
            } catch (error) {
              if (!(error instanceof AbortError)) {
                showErrorNotification(mapLlmErrorToReadable(error));
              }
            } finally {
              if (this.presetTestAbortController === abortController) {
                this.presetTestAbortController = undefined;
              }
              button.setDisabled(false).setButtonText("Test");
            }
          }),
        );
      },
    };

    const promptLibrary: SettingsRow = {
      name: "📚 Prompt library folder",
      desc: "The folder in your vault where prompt files are stored. Commands will be automatically generated from this directory structure.",
      render: (setting) => {
        setting.addText((text) =>
          text
            .setValue(this.plugin.settings?.promptLibraryDirectory || "")
            .onChange(async (value) => {
              this.plugin.settings.promptLibraryDirectory = value;
              await this.saveSettings();
            })
            .setPlaceholder("_prompts"),
        );
      },
    };

    const commandLabel: SettingsRow = {
      name: "📝 Command label",
      desc: "The label used for the custom prompt command in the command palette and modal header.",
      render: (setting) => {
        setting.addText((text) =>
          text
            .setValue(
              this.plugin.settings?.customPromptCommandLabel || "Custom prompt",
            )
            .onChange(async (value) => {
              this.plugin.settings.customPromptCommandLabel = value;
              await this.saveSettings();
            })
            .setPlaceholder("Custom prompt"),
        );
      },
    };

    const promptDefaults = PROMPT_OPTION_DEFINITIONS.map(
      (definition): SettingsRow => ({
        name: definition.settingName,
        desc: definition.settingDesc,
        render: (setting) =>
          definition.renderForSettings(
            setting,
            () => this.plugin.settings.globalPromptOptions,
            (options) => {
              this.plugin.settings.globalPromptOptions = options;
              void this.saveSettings();
            },
          ),
      }),
    );
    return [
      {
        type: "group",
        heading: "LLM presets",
        items: [
          ...(Platform.isDesktopApp ? [localOllama] : []),
          currentPreset,
          presetName,
        ],
      },
      {
        type: "group",
        heading: "Provider configuration",
        items: [apiKey, baseUrl, model, reasoningEffort, project, testPreset],
      },
      {
        type: "group",
        heading: "Prompt library",
        items: [promptLibrary, commandLabel],
      },
      { type: "group", heading: "Prompt defaults", items: promptDefaults },
    ];
  }

  private async connectToOllama(
    setting: Setting,
    button: ButtonComponent,
  ): Promise<void> {
    button.setDisabled(true).setButtonText("Checking...");
    const settings = this.plugin.settings;
    const localPresets = settings.presets.filter(
      (preset) => preset.providerUrl === OLLAMA_BASE_URL,
    );
    const preferred =
      localPresets.find((preset) => preset.id === settings.currentPresetId) ??
      localPresets[0];
    let model: string | undefined;
    try {
      model = await findLocalOllamaModel(
        obsidianFetchAdapter,
        AbortSignal.timeout(10_000),
        preferred?.model,
      );
    } catch {
      setting.setDesc(
        `Could not read models from ${OLLAMA_URL}. Start Ollama on this computer, then connect again.`,
      );
      return;
    } finally {
      button.setDisabled(false).setButtonText(CONNECT_TO_OLLAMA);
    }
    if (!button.buttonEl.isConnected) return;
    if (!model) {
      setting.setDesc(
        `Ollama is running. In a terminal, run ollama pull ${OLLAMA_STARTER_MODEL}, then connect again.`,
      );
      return;
    }

    let preset = localPresets.find(
      (candidate) => candidate.model === model && candidate.apiKey.trim(),
    );
    if (!preset) {
      preset = {
        ...createProviderPreset("Ollama"),
        providerUrl: OLLAMA_BASE_URL,
        model,
        apiKey: "ollama",
      };
      settings.presets.push(preset);
    }
    settings.currentPresetId = preset.id;
    this.refreshPresetControls();
    await this.saveSettings();
  }

  private async saveSettings(): Promise<void> {
    try {
      await this.plugin.saveSettings();
    } catch (error) {
      showErrorNotification({
        title: "Could not save settings",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }

  override hide(): void {
    this.clearPendingRequests();
    super.hide();
  }

  private clearPendingRequests(): void {
    this.presetTestAbortController?.abort();
    this.presetTestAbortController = undefined;
    this.cancelReasoningSupportRefresh();
  }

  private cancelReasoningSupportRefresh(): void {
    this.reasoningSupportLookupId += 1;
    this.cancelRefreshTimer?.();
    this.cancelRefreshTimer = undefined;
  }

  private showModelCatalogStatus(
    setting: Setting,
    result: ProviderModelsResult | undefined,
    model = "",
  ): void {
    this.clearStatusClasses(setting);
    if (!result) {
      setting.setDesc("Loading models from provider...");
      return;
    }

    if (result.status === "success") {
      if (!model) {
        setting.setDesc(
          "Select a provider model or enter a custom model name.",
        );
      } else if (result.models.some(({ id }) => id === model)) {
        setting.setDesc("Model found in provider catalog.");
        setting.descEl.addClass(styles.statusSuccess!);
      } else {
        setting.setDesc(
          "Model is not listed by the provider. Custom model names are still allowed.",
        );
        setting.descEl.addClass(styles.statusWarning!);
      }
      return;
    }

    const description =
      result.reason === "invalid-config"
        ? "Enter a valid Base URL to load model suggestions. Custom model names are allowed."
        : result.reason === "lookup-failed"
          ? "Could not load provider models. Custom model names are still allowed."
          : "This provider does not return a model catalog. Custom model names are allowed.";
    setting.setDesc(description);
    setting.descEl.addClass(styles.statusMuted!);
  }

  private setModelSuggestions(
    datalist: HTMLDataListElement,
    modelIds: readonly string[],
  ): void {
    datalist.empty();
    for (const modelId of [...modelIds].sort()) {
      datalist.createEl("option", { value: modelId });
    }
  }

  private showReasoningSupport(
    setting: Setting,
    dropdown: DropdownComponent,
    support: ModelReasoningSupport | undefined,
  ): boolean {
    this.clearStatusClasses(setting);

    if (!support) {
      this.setReasoningOptions(dropdown, REASONING_EFFORTS);
      setting.setDesc("Checking model reasoning support...");
      dropdown.setDisabled(false);
      return false;
    }

    if (support.status === "supported") {
      const supportedEfforts = new Set<string>(support.efforts);
      this.setReasoningOptions(dropdown, support.efforts);
      setting.setDesc("This model supports reasoning effort.");
      setting.descEl.addClass(styles.statusSuccess!);
      dropdown.setDisabled(false);
      return (
        this.plugin.currentPreset.reasoningEffort !== undefined &&
        !supportedEfforts.has(this.plugin.currentPreset.reasoningEffort)
      );
    }

    if (support.status === "unsupported") {
      this.setReasoningOptions(dropdown, []);
      setting.setDesc(
        "This model does not advertise reasoning effort support. Provider default will be used.",
      );
      setting.descEl.addClass(styles.statusWarning!);
      dropdown.setDisabled(true);
      return this.plugin.currentPreset.reasoningEffort !== undefined;
    }

    const description =
      support.reason === "invalid-config"
        ? "Enter a valid Base URL and model name to check reasoning support."
        : support.reason === "lookup-failed"
          ? "Could not check reasoning support. Verify the provider URL and API key, then retry."
          : "This provider does not advertise reasoning capabilities. Check its model documentation before selecting an effort.";
    this.setReasoningOptions(dropdown, REASONING_EFFORTS);
    setting.setDesc(description);
    setting.descEl.addClass(styles.statusMuted!);
    dropdown.setDisabled(false);
    return false;
  }

  private setReasoningOptions(
    dropdown: DropdownComponent,
    efforts: readonly string[],
  ): void {
    const selectedValue = this.plugin.currentPreset.reasoningEffort ?? "";
    dropdown.selectEl.empty();
    dropdown.addOption("", "Provider default");
    for (const effort of efforts) {
      dropdown.addOption(effort, capitalize(effort));
    }
    dropdown.setValue(selectedValue);
  }

  private clearStatusClasses(setting: Setting): void {
    setting.descEl.removeClass(
      styles.statusSuccess!,
      styles.statusWarning!,
      styles.statusMuted!,
    );
  }
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
