import * as hmUI from '@zos/ui';
import { readSpeciesChunk } from '../utils/pokedex';

const MOVES_PER_PAGE = 8;

Page({
  state: { number: 1, species: null, text: null, mode: 'entry', movePage: 0 },
  onInit(params) {
    const parsed = Number(params);
    this.state.number = Math.max(1, Math.min(1025, parsed || getApp()._options.globalData.nationalDexNumber || 1));
    this.state.species = readSpeciesChunk(this.state.number);
  },
  render() {
    const s = this.state.species;
    if (!s) {
      this.state.text.setProperty(hmUI.prop.TEXT, 'Pokédex chunk not found. Run npm run build:data and rebuild.');
      return;
    }
    if (this.state.mode === 'entry') {
      this.state.text.setProperty(hmUI.prop.TEXT,
        `#${String(s.id).padStart(4, '0')}  ${s.name}\n${s.types.join(' / ')}\nHeight ${s.heightM} m · Weight ${s.weightKg} kg\n\n${s.description || 'No English Pokédex entry found.'}\n\nEntry version: ${s.entryVersion || 'not listed'}`);
      return;
    }
    const start = this.state.movePage * MOVES_PER_PAGE;
    const moves = s.moves.slice(start, start + MOVES_PER_PAGE);
    const lines = moves.length ? moves.map((move) => `Lv ${move.level}: ${move.name}`).join('\n') : 'No Scarlet/Violet level-up moves listed.';
    const pages = Math.max(1, Math.ceil(s.moves.length / MOVES_PER_PAGE));
    this.state.text.setProperty(hmUI.prop.TEXT,
      `#${String(s.id).padStart(4, '0')} ${s.name}\nScarlet/Violet · level-up moves\nPage ${this.state.movePage + 1}/${pages} · ${s.moves.length} moves\n\n${lines}`);
  },
  build() {
    hmUI.createWidget(hmUI.widget.FILL_RECT, { x: 0, y: 0, w: 390, h: 450, color: 0x101820 });
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: 18, y: 14, w: 354, h: 32, text: 'POKÉMON DETAILS',
      color: 0xffcb05, text_size: 20, align_h: hmUI.align.CENTER_H,
    });
    this.state.text = hmUI.createWidget(hmUI.widget.TEXT, {
      x: 24, y: 58, w: 342, h: 285, text: 'Loading…',
      color: 0xffffff, text_size: 18, align_h: hmUI.align.LEFT,
      text_style: hmUI.text_style.WRAP,
    });
    hmUI.createWidget(hmUI.widget.BUTTON, {
      x: 18, y: 366, w: 108, h: 54, text: 'ENTRY',
      click_func: () => { this.state.mode = 'entry'; this.render(); },
    });
    hmUI.createWidget(hmUI.widget.BUTTON, {
      x: 140, y: 366, w: 108, h: 54, text: 'MOVES ◀',
      click_func: () => {
        this.state.mode = 'moves';
        const pages = Math.max(1, Math.ceil((this.state.species ? this.state.species.moves.length : 0) / MOVES_PER_PAGE));
        this.state.movePage = (this.state.movePage + pages - 1) % pages;
        this.render();
      },
    });
    hmUI.createWidget(hmUI.widget.BUTTON, {
      x: 262, y: 366, w: 108, h: 54, text: 'MOVES ▶',
      click_func: () => {
        this.state.mode = 'moves';
        const pages = Math.max(1, Math.ceil((this.state.species ? this.state.species.moves.length : 0) / MOVES_PER_PAGE));
        this.state.movePage = (this.state.movePage + 1) % pages;
        this.render();
      },
    });
    this.render();
  },
});
