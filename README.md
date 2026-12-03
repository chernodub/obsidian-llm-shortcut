# LLM Shortcut

[![downloads shield](https://img.shields.io/badge/dynamic/json?logo=obsidian&color=%23483699&label=downloads&query=%24%5B%22llm-shortcut%22%5D.downloads&url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json)](https://www.obsidianstats.com/plugins/llm-shortcut)

Run a prompt on selected text in Obsidian. Save the prompt as a Markdown note to use it again from the command palette.

## Set up local AI with Ollama

1. [Download Ollama](https://ollama.com/download) and open it on the computer where you use Obsidian. If you use the terminal version, run `ollama serve` and leave it running.
2. In a terminal, run `ollama pull gemma3:1b` to download the model (806 MB).
3. In Obsidian 1.8.7 or later, open **Settings → Community plugins → Browse**. Find **LLM Shortcut**, then click **Install** and **Enable**.
4. Open **Settings → LLM Shortcut** and click **Connect to Ollama**. On first setup, the plugin selects `gemma3:1b` if installed. Click **Test** to get a response from the model on your computer.

![Connect to Ollama in plugin settings and test the local model](docs/demos/ollama-setup.gif)

## Try it on a packing list

Create a folder named `_prompts` in your vault. Add a note called `Packing checklist.md` and paste this prompt into it:

```text
Convert comma-separated items to task lines. Begin each line with "- [ ] ". Return only those lines.

Example input: hat, boots
Example output:
- [ ] hat
- [ ] boots
```

In another note, type `Passport, train tickets, phone charger` and select those words. Open the command palette and run **LLM Shortcut: Packing checklist**. The checkboxes replace the selected text.

![Run the saved packing checklist command on three selected items](docs/demos/packing-checklist.gif)

## Use another provider

In plugin settings, add a preset and enter your provider's API key, OpenAI-compatible base URL, and model name. [OpenRouter setup example](./openrouter.ai.md)

**What your provider receives.** A prompt command sends the prompt text and, by default, the entire active note to the preset's base URL, even when you select one paragraph. With a blank base URL, prompts and preset tests go to OpenAI at `https://api.openai.com/v1`. To send only the selected note text, set both [context sizes](#context-for-llm) to 0 for that prompt.

Opening configured plugin settings, switching presets, or editing the base URL or API key fetches the provider's model list using the configured key. You can also refresh the list manually. Testing a preset sends the fixed prompt `Reply only with OK.` The plugin saves each preset's API key in plain text in its `data.json` file under the vault's configuration folder.

## Features

- Use your own OpenAI-compatible providers (OpenAI, OpenRouter, and others with compatible endpoints)
- Prompt files become commands automatically (including nested folders)
- Streaming output directly into the editor selection/cursor
- Custom prompt command for one-off prompts without creating a file
- Configurable reasoning effort for supported models
- Provider capability checks that flag unsupported reasoning levels
- Provider model autocomplete with support for custom model names
- Multiple provider/model presets with a response test for the current preset

## Advanced prompt features

### `info-mode` popup

This feature is a “show result, don’t edit my note” mode. Normally, this plugin writes the AI response directly into your note (at cursor/selection).

If you set this in your prompt file frontmatter: `llm-shortcut-prompt-response-processing-mode: info` the response is shown in a popup window instead.

The popup opens with your prompt name as the title, shows a loading state, then streams in the AI answer live.

The answer is rendered as Markdown (so headings/lists/tables display nicely).

Your note content is not replaced in this mode.

Good use case: dictionary/explanation prompts (like prompt-examples/Foreign word explanation.md) where you want to read info quickly without changing the document.

### Selection-Only Commands

Some prompts work best when applied to a specific selection of text. You can mark a command as selection-only by adding frontmatter to your prompt file:

```yaml
---
llm-shortcut-selection-mode: selection-only
---
Your prompt content here...
```

When a command is marked as selection-only, it will:

- Require text to be selected before execution
- Show an error notification if you try to run it without a selection
- Only process the selected text (and the document context) when executed

This is useful for prompts that are designed to transform, analyze, or modify specific portions of text rather than working with the entire document.

<video width="350" alt="Demo Selection Only" src="https://github.com/user-attachments/assets/4eabe88a-d4c5-4928-b357-ad0928b7484b"></video>

### Context for LLM

By default, the plugin sends the entire file content to the LLM, marking the areas that should be modified (either a text selection or the caret position). The LLM uses the full file as context when making modifications.

You can limit the context window by specifying the number of characters to include before and after the selection or caret position. This is particularly useful when working with very long documents or when you want to focus the LLM's attention on a specific area.

To configure the context size, add these parameters to your prompt file's frontmatter:

```yaml
---
llm-shortcut-context-size-before: 256
llm-shortcut-context-size-after: 0
---
Your prompt content here...
```

- `llm-shortcut-context-size-before`: Number of characters to include before the selection (default: entire file)
- `llm-shortcut-context-size-after`: Number of characters to include after the selection (default: entire file)

## Built-in command: custom prompt

The plugin also adds a command for ad-hoc prompting (default label: `Custom prompt`).

You can rename this in settings via `📝 Command label`.

## Our use cases

- Improve clarity and grammar in selected paragraphs
- Translate selected text while preserving formatting
- Convert free text into a table
- Explain unfamiliar words in context
- Generate concise summaries/checklists from meeting notes

Ready-made examples are available in [`prompt-examples`](./prompt-examples).

## Integrations

- [OpenRouter setup example](./openrouter.ai.md)

## License

MIT
