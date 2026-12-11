import { App, PluginSettingTab, Setting } from "obsidian";
import { HIGHLIGHT_COLORS } from "./types";
import type ReadingMarginPlugin from "./main";

export class MarginSettingTab extends PluginSettingTab {
  plugin: ReadingMarginPlugin;

  constructor(app: App, plugin: ReadingMarginPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  private async save(): Promise<void> {
    await this.plugin.saveSettings();
    this.plugin.applyThemeVars();
    await this.plugin.refreshAllViews(true);
  }

  display(): void {
    const { containerEl } = this;
    const t = (key: string, vars?: Record<string, string | number>) => this.plugin.t(key, vars);
    containerEl.empty();
    containerEl.addClass("rm-settings");

    containerEl.createEl("h2", { text: t("settings.tab") });
    containerEl.createEl("div", { text: `v${this.plugin.manifest?.version ?? "?"}`, cls: "rm-settings-version" });

    containerEl.createEl("h3", { text: t("settings.appearance") });
    new Setting(containerEl)
      .setName(t("settings.defaultColor"))
      .setDesc(t("settings.defaultColorDesc"))
      .addDropdown((dropdown) => {
        for (const color of HIGHLIGHT_COLORS) {
          dropdown.addOption(color, this.plugin.translator.colorLabel(color));
        }
        dropdown.setValue(this.plugin.settings.defaultColor);
        dropdown.onChange(async (value) => {
          this.plugin.settings.defaultColor = value as typeof this.plugin.settings.defaultColor;
          await this.save();
        });
      });

    for (const color of HIGHLIGHT_COLORS) {
      new Setting(containerEl)
        .setName(this.plugin.translator.colorLabel(color))
        .addColorPicker((picker) =>
          picker.setValue(this.plugin.settings.colors[color]).onChange(async (value) => {
            this.plugin.settings.colors[color] = value;
            await this.save();
          })
        );
    }

    new Setting(containerEl)
      .setName(t("settings.opacity"))
      .setDesc(t("settings.opacityDesc"))
      .addSlider((slider) =>
        slider
          .setLimits(0.1, 0.65, 0.05)
          .setValue(this.plugin.settings.fillOpacity)
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.fillOpacity = value;
            await this.save();
          })
      );

    new Setting(containerEl)
      .setName(t("settings.style"))
      .addDropdown((dropdown) =>
        dropdown
          .addOption("background", t("settings.styleBackground"))
          .addOption("underline", t("settings.styleUnderline"))
          .setValue(this.plugin.settings.style)
          .onChange(async (value) => {
            this.plugin.settings.style = value as "background" | "underline";
            await this.save();
          })
      );

    containerEl.createEl("h3", { text: t("settings.interaction") });
    new Setting(containerEl)
      .setName(t("settings.toolbar"))
      .setDesc(t("settings.toolbarDesc"))
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.showSelectionToolbar).onChange(async (value) => {
          this.plugin.settings.showSelectionToolbar = value;
          await this.save();
        })
      );
    new Setting(containerEl)
      .setName(t("settings.toolbarLayout"))
      .addDropdown((dropdown) =>
        dropdown
          .addOption("horizontal", t("settings.toolbarHorizontal"))
          .addOption("vertical", t("settings.toolbarVertical"))
          .setValue(this.plugin.settings.toolbarLayout)
          .onChange(async (value) => {
            this.plugin.settings.toolbarLayout = value as "horizontal" | "vertical";
            await this.save();
          })
      );
    new Setting(containerEl)
      .setName(t("settings.autoSidebar"))
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.autoOpenSidebar).onChange(async (value) => {
          this.plugin.settings.autoOpenSidebar = value;
          await this.save();
        })
      );
    new Setting(containerEl)
      .setName(t("settings.position"))
      .setDesc(t("settings.positionDesc"))
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.rememberPosition).onChange(async (value) => {
          this.plugin.settings.rememberPosition = value;
          await this.save();
        })
      );
    new Setting(containerEl)
      .setName(t("settings.continuous"))
      .setDesc(t("settings.continuousDesc"))
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.continuousHighlight).onChange(async (value) => {
          this.plugin.settings.continuousHighlight = value;
          await this.save();
        })
      );
    new Setting(containerEl)
      .setName(t("settings.density"))
      .addDropdown((dropdown) =>
        dropdown
          .addOption("comfortable", t("settings.densityComfortable"))
          .addOption("compact", t("settings.densityCompact"))
          .setValue(this.plugin.settings.sidebarDensity)
          .onChange(async (value) => {
            this.plugin.settings.sidebarDensity = value as "comfortable" | "compact";
            await this.save();
          })
      );
    new Setting(containerEl)
      .setName(t("settings.fontSize"))
      .addDropdown((dropdown) =>
        dropdown
          .addOption("small", t("settings.fontSmall"))
          .addOption("normal", t("settings.fontNormal"))
          .addOption("large", t("settings.fontLarge"))
          .setValue(this.plugin.settings.sidebarFontSize)
          .onChange(async (value) => {
            this.plugin.settings.sidebarFontSize = value as "small" | "normal" | "large";
            await this.save();
          })
      );

    containerEl.createEl("h3", { text: t("settings.storage") });
    new Setting(containerEl)
      .setName(t("settings.storageFolder"))
      .setDesc(t("settings.storageFolderDesc"))
      .addText((text) =>
        text
          .setPlaceholder("reading-margin")
          .setValue(this.plugin.settings.storageFolder)
          .onChange(async (value) => {
            const previous = this.plugin.settings.storageFolder;
            const folder = value.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
            this.plugin.settings.storageFolder = folder || "reading-margin";
            await this.save();
            if (previous !== this.plugin.settings.storageFolder) this.plugin.resetStore();
          })
      );
    new Setting(containerEl)
      .setName(t("settings.exportFolder"))
      .setDesc(t("settings.exportFolderDesc"))
      .addText((text) =>
        text
          .setPlaceholder("阅读边注")
          .setValue(this.plugin.settings.exportFolder)
          .onChange(async (value) => {
            this.plugin.settings.exportFolder = value.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "") || "阅读边注";
            await this.save();
          })
      );
    new Setting(containerEl)
      .setName(t("settings.includeNote"))
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.includeNoteInExport).onChange(async (value) => {
          this.plugin.settings.includeNoteInExport = value;
          await this.save();
        })
      );
    new Setting(containerEl)
      .setName(t("settings.openExport"))
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.openExportAfterCreate).onChange(async (value) => {
          this.plugin.settings.openExportAfterCreate = value;
          await this.save();
        })
      );
    new Setting(containerEl)
      .setName(t("settings.keepDeleted"))
      .setDesc(t("settings.keepDeletedDesc"))
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.keepDeletedNotes).onChange(async (value) => {
          this.plugin.settings.keepDeletedNotes = value;
          await this.save();
        })
      );

    new Setting(containerEl)
      .setName(t("settings.data"))
      .setDesc(t("settings.copyPathDesc"))
      .addButton((button) =>
        button.setButtonText(t("settings.copyPath")).onClick(async () => {
          const path = `${this.plugin.settings.storageFolder}/files`;
          try {
            await navigator.clipboard.writeText(path);
            this.plugin.notify(t("notice.dataPathCopied"));
          } catch {
            this.plugin.notify(path);
          }
        })
      );

    new Setting(containerEl)
      .setName(t("settings.language"))
      .addDropdown((dropdown) =>
        dropdown
          .addOption("auto", t("settings.languageAuto"))
          .addOption("zh", t("settings.languageZh"))
          .addOption("en", t("settings.languageEn"))
          .setValue(this.plugin.settings.language)
          .onChange(async (value) => {
            this.plugin.settings.language = value as typeof this.plugin.settings.language;
            await this.save();
            this.display();
          })
      );

    containerEl.createEl("p", { text: t("settings.privacy"), cls: "rm-settings-note" });
    containerEl.createEl("p", { text: t("settings.aboutDesc"), cls: "rm-settings-note" });
  }
}