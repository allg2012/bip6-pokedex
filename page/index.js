import * as hmUI from '@zos/ui';
import { push } from '@zos/router';
import { readSpeciesChunk } from '../utils/pokedex';

const MAX_SPECIES = 1025;
const TEXT_STYLE = {
  x: 24, y: 62, w: 342, h: 115,
  color: 0xffffff, text_size: 28,
  align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V,
  text_style: hmUI.text_style.WRAP,
};

Page({
  state: { number: 1, title: null, info: null },
  onInit() {
    const saved = getApp()._options.globalData.nationalDexNumber;
    this.state.number = Math.max(1, Math.min(MAX_SPECIES, Number(saved) || 1));
  },
  updateDisplay() {
    const species = readSpeciesChunk(this.state.number);
    if (!species) {
      this.state.title.setProperty(hmUI.prop.TEXT, 'Pokédex data missing');
      this.state.info.setProperty(hmUI.prop.TEXT, 'Run npm run build:data, then rebuild the app.');
      return;
    }
    this.state.title.setProperty(hmUI.prop.TEXT, `#${String(species.id).padStart(4, '0')}\n${species.name}`);
    this.state.info.setProperty(hmUI.prop.TEXT, `${species.types.join(' / ')}\n${species.heightM} m  ·  ${species.weightKg} kg\n\nTap DETAILS for the Pokédex entry and moves.`);
  },
  changeNumber(delta) {
    this.state.number = ((this.state.number - 1 + delta + MAX_SPECIES) % MAX_SPECIES) + 1;
    getApp()._options.globalData.nationalDexNumber = this.state.number;
    this.updateDisplay();
  },
  build() {
    hmUI.createWidget(hmUI.widget.FILL_RECT, { x: 0, y: 0, w: 390, h: 450, color: 0x101820 });
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: 20, y: 12, w: 350, h: 36, text: 'OFFLINE POKÉDEX',
      color: 0xffcb05, text_size: 21, align_h: hmUI.align.CENTER_H,
    });
    this.state.title = hmUI.createWidget(hmUI.widget.TEXT, { ...TEXT_STYLE, text: 'Loading…' });
    this.state.info = hmUI.createWidget(hmUI.widget.TEXT, {
      x: 24, y: 190, w: 342, h: 110, text: '', color: 0xffffff,
      text_size: 19, align_h: hmUI.align.CENTER_H,
      text_style: hmUI.text_style.WRAP,
    });
    hmUI.createWidget(hmUI.widget.BUTTON, {
      x: 20, y: 330, w: 100, h: 58, text: 'PREV',
      click_func: () => this.changeNumber(-1),
    });
    hmUI.createWidget(hmUI.widget.BUTTON, {
      x: 145, y: 330, w: 100, h: 58, text: 'DETAILS',
      click_func: () => {
        getApp()._options.globalData.nationalDexNumber = this.state.number;
        push({ url: 'page/detail', param: String(this.state.number) });
      },
    });
    hmUI.createWidget(hmUI.widget.BUTTON, {
      x: 270, y: 330, w: 100, h: 58, text: 'NEXT',
      click_func: () => this.changeNumber(1),
    });
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: 20, y: 405, w: 350, h: 30, text: 'Browse #1–1025 · offline',
      color: 0xb0bec5, text_size: 15, align_h: hmUI.align.CENTER_H,
    });
    this.updateDisplay();
  },
});
