// Motor de pixel-art chibi 24x28 — 9 amigos de La Ruleta de Hiram + MuesIi.
(() => {
  const CHARACTERS = [
    { id: 'sparquis', name: 'Sparquis', tagline: 'el jinchuriki del semen', color: '#a8e6cf' },
    { id: 'chooowy', name: 'Chooowy', tagline: 'no jueguen deadlock con el', color: '#4cc9f0' },
    { id: 'citrico', name: 'Citrico', tagline: 'amante del comunismo', color: '#ff70a6' },
    { id: 'vinnmonke', name: 'Vinnmonke', tagline: 'Cachón maximo', color: '#3a86ff' },
    { id: 'acepedox', name: 'Acepedox', tagline: 'mega mongolico', color: '#72efdd' },
    { id: 'negrito', name: 'Negrito', tagline: 'vampiro lacteo', color: '#ff4d6d' },
    { id: 'letrel', name: 'LETREL', tagline: 'y la de trabajar?', color: '#ff85c0' },
    { id: 'sumamaesnuestra', name: 'sumamaesnuestra', tagline: 'ohtia', color: '#ffd166' },
    { id: 'haunted', name: 'Haunted', tagline: 'carlos te amo', color: '#c77dff' },
    { id: 'muesii', name: 'MuesIi', tagline: 'avena con miel', color: '#e9c46a' },
  ];

  const OUT = '#14101c';

  // Paleta de pelo/piel por personaje, para dibujar la nuca (cabeza de espaldas)
  const HEADS = {
    sparquis: { hair: '#1c1615', skin: '#dca37c' },
    chooowy: { hair: '#1b1618', skin: '#d49b72' },
    citrico: { hair: '#261513', skin: '#eab693', long: true },
    vinnmonke: { hair: '#211b19', skin: '#e2ac89' },
    acepedox: { hair: '#221a17', skin: '#f0c4a8' },
    negrito: { hair: '#1a1414', skin: '#eac09e', long: true },
    letrel: { hair: '#18161c', skin: '#d89d74' },
    sumamaesnuestra: { hair: '#16141a', skin: '#d9a179', fade: true },
    haunted: { hair: '#14141c', skin: '#eed0ba' },
    muesii: { hair: '#c98a3c', skin: '#e8b98f' },
  };

  function px(ctx, x, y, color, w = 1, h = 1) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  function drawBaseChibi(ctx, opts, frame = 0) {
    const {
      skin, skinShadow, shirt, shirtShadow, pants,
      shoes = '#f0f4ff', sleeves = null, shortDress = false, bareShoulders = false,
    } = opts;
    const hopY = frame === 1 ? -1 : 0;
    const legY = frame === 1 ? 22 : 23;
    px(ctx, 7, legY, OUT, 5, 4);
    px(ctx, 12, legY, OUT, 5, 4);
    px(ctx, 8, legY, pants, 3, 2);
    px(ctx, 13, legY, pants, 3, 2);
    px(ctx, 8, legY + 2, shoes, 3, 2);
    px(ctx, 13, legY + 2, shoes, 3, 2);
    px(ctx, 6, 16 + hopY, OUT, 12, 8);
    px(ctx, 7, 17 + hopY, shirt, 10, 6);
    px(ctx, 7, 22 + hopY, shirtShadow || shirt, 10, 1);
    if (shortDress) {
      px(ctx, 6, 21 + hopY, OUT, 12, 3);
      px(ctx, 7, 21 + hopY, shirt, 10, 2);
    }
    if (bareShoulders) px(ctx, 7, 17 + hopY, skin, 10, 2);
    const armCol = sleeves || shirt;
    if (!opts.hideLeftArm) {
      px(ctx, 4, 17 + hopY, OUT, 3, 6);
      px(ctx, 5, 18 + hopY, armCol, 2, 3);
      px(ctx, 5, 21 + hopY, skin, 2, 1);
    }
    if (!opts.hideRightArm) {
      px(ctx, 17, 17 + hopY, OUT, 3, 6);
      px(ctx, 17, 18 + hopY, armCol, 2, 3);
      px(ctx, 17, 21 + hopY, skin, 2, 1);
    }
    px(ctx, 6, 4 + hopY, OUT, 12, 13);
    px(ctx, 5, 5 + hopY, OUT, 14, 11);
    px(ctx, 4, 9 + hopY, OUT, 2, 4);
    px(ctx, 18, 9 + hopY, OUT, 2, 4);
    px(ctx, 5, 10 + hopY, skinShadow, 1, 2);
    px(ctx, 18, 10 + hopY, skinShadow, 1, 2);
    px(ctx, 6, 5 + hopY, skin, 12, 11);
    px(ctx, 7, 15 + hopY, skinShadow, 10, 1);
    px(ctx, 11, 12 + hopY, skinShadow, 2, 1);
  }

  function drawEyes(ctx, hopY, eyeColor = '#1b141a', browsColor = '#1b141a') {
    px(ctx, 7, 8 + hopY, browsColor, 3, 1);
    px(ctx, 14, 8 + hopY, browsColor, 3, 1);
    px(ctx, 8, 10 + hopY, eyeColor, 2, 2);
    px(ctx, 14, 10 + hopY, eyeColor, 2, 2);
    px(ctx, 8, 10 + hopY, '#ffffff', 1, 1);
    px(ctx, 14, 10 + hopY, '#ffffff', 1, 1);
  }

  function renderCharacterGrid(id, frame = 0) {
    const canvas = document.createElement('canvas');
    canvas.width = 24;
    canvas.height = 28;
    const ctx = canvas.getContext('2d');
    const hopY = frame === 1 ? -1 : 0;

    switch (id) {
      case 'sparquis': {
        drawBaseChibi(ctx, { skin: '#dca37c', skinShadow: '#c0845d', shirt: '#e3ecd8', shirtShadow: '#c7d4b8', pants: '#222a3a', shoes: '#f8f9fa' }, frame);
        drawEyes(ctx, hopY, '#1e1412', '#1c1514');
        px(ctx, 9, 13 + hopY, '#231917', 6, 1);
        px(ctx, 10, 14 + hopY, '#c97b6d', 4, 1);
        px(ctx, 10, 15 + hopY, '#231917', 4, 2);
        px(ctx, 9, 17 + hopY, '#ffd166', 1, 2);
        px(ctx, 14, 17 + hopY, '#ffd166', 1, 2);
        px(ctx, 10, 19 + hopY, '#ffd166', 4, 1);
        px(ctx, 5, 2 + hopY, OUT, 14, 5);
        px(ctx, 6, 1 + hopY, OUT, 12, 2);
        px(ctx, 6, 2 + hopY, '#1c1615', 12, 5);
        px(ctx, 5, 4 + hopY, '#1c1615', 2, 4);
        px(ctx, 17, 4 + hopY, '#1c1615', 2, 4);
        px(ctx, 8, 7 + hopY, '#1c1615', 2, 2);
        px(ctx, 11, 7 + hopY, '#1c1615', 2, 2);
        px(ctx, 15, 7 + hopY, '#1c1615', 1, 2);
        px(ctx, 8, 3 + hopY, '#382c29', 2, 1);
        px(ctx, 13, 2 + hopY, '#382c29', 2, 1);
        px(ctx, 11, 5 + hopY, '#382c29', 2, 1);
        break;
      }
      case 'chooowy': {
        drawBaseChibi(ctx, { skin: '#d49b72', skinShadow: '#b87e56', shirt: '#1b1d26', shirtShadow: '#111218', pants: '#2b2d42', shoes: '#e5e5e5', hideLeftArm: true }, frame);
        px(ctx, 8, 19 + hopY, '#7c859e', 2, 2);
        px(ctx, 11, 19 + hopY, '#7c859e', 2, 2);
        px(ctx, 14, 19 + hopY, '#7c859e', 2, 2);
        drawEyes(ctx, hopY, '#1a1414', '#1a1414');
        px(ctx, 9, 14 + hopY, '#9e6248', 5, 1);
        px(ctx, 14, 13 + hopY, '#9e6248', 1, 1);
        px(ctx, 6, 9 + hopY, '#0e0e14', 5, 4);
        px(ctx, 13, 9 + hopY, '#0e0e14', 5, 4);
        px(ctx, 11, 10 + hopY, '#0e0e14', 2, 1);
        px(ctx, 7, 10 + hopY, '#d49b72', 3, 2);
        px(ctx, 14, 10 + hopY, '#d49b72', 3, 2);
        px(ctx, 8, 10 + hopY, '#181414', 2, 2);
        px(ctx, 14, 10 + hopY, '#181414', 2, 2);
        px(ctx, 7, 10 + hopY, '#38ef7d', 2, 1);
        px(ctx, 15, 10 + hopY, '#ffffff', 1, 1);
        px(ctx, 5, 2 + hopY, OUT, 14, 5);
        px(ctx, 6, 2 + hopY, '#1b1618', 12, 5);
        px(ctx, 5, 4 + hopY, '#1b1618', 2, 4);
        px(ctx, 17, 4 + hopY, '#1b1618', 2, 4);
        px(ctx, 7, 3 + hopY, '#33292d', 2, 1);
        px(ctx, 12, 3 + hopY, '#33292d', 3, 1);
        px(ctx, 1, 7 + hopY, OUT, 4, 9);
        px(ctx, 2, 6 + hopY, OUT, 2, 3);
        px(ctx, 2, 7 + hopY, '#d49b72', 1, 4);
        px(ctx, 2, 11 + hopY, '#d49b72', 2, 3);
        px(ctx, 3, 14 + hopY, '#1b1d26', 3, 5);
        break;
      }
      case 'citrico': {
        px(ctx, 2, 4 + hopY, OUT, 20, 16);
        px(ctx, 3, 3 + hopY, '#261513', 18, 16);
        drawBaseChibi(ctx, { skin: '#eab693', skinShadow: '#cf9874', shirt: '#f6f8ff', shirtShadow: '#dce3f7', pants: '#eab693', shoes: '#ffffff', sleeves: '#eab693', shortDress: true, bareShoulders: true }, frame);
        px(ctx, 8, 17 + hopY, '#f6f8ff', 1, 2);
        px(ctx, 15, 17 + hopY, '#f6f8ff', 1, 2);
        px(ctx, 8, 19 + hopY, '#4361ee', 1, 1);
        px(ctx, 12, 19 + hopY, '#4cc9f0', 1, 1);
        px(ctx, 10, 21 + hopY, '#4361ee', 1, 1);
        px(ctx, 14, 20 + hopY, '#4361ee', 1, 1);
        px(ctx, 8, 22 + hopY, '#4cc9f0', 1, 1);
        px(ctx, 15, 22 + hopY, '#4361ee', 1, 1);
        px(ctx, 5, 19 + hopY, '#2b2d42', 1, 1);
        drawEyes(ctx, hopY, '#241614', '#241614');
        px(ctx, 7, 10 + hopY, '#14101c', 1, 1);
        px(ctx, 16, 10 + hopY, '#14101c', 1, 1);
        px(ctx, 7, 12 + hopY, '#f28482', 2, 1);
        px(ctx, 15, 12 + hopY, '#f28482', 2, 1);
        px(ctx, 10, 14 + hopY, '#d96b6b', 4, 1);
        px(ctx, 4, 2 + hopY, '#261513', 16, 5);
        px(ctx, 3, 6 + hopY, '#261513', 4, 12);
        px(ctx, 17, 6 + hopY, '#261513', 4, 12);
        px(ctx, 4, 8 + hopY, '#4f2922', 2, 2);
        px(ctx, 5, 13 + hopY, '#4f2922', 1, 2);
        px(ctx, 18, 9 + hopY, '#4f2922', 2, 2);
        px(ctx, 18, 14 + hopY, '#4f2922', 1, 2);
        px(ctx, 9, 4 + hopY, '#4f2922', 2, 2);
        break;
      }
      case 'vinnmonke': {
        drawBaseChibi(ctx, { skin: '#e2ac89', skinShadow: '#c58e6b', shirt: '#1652d0', shirtShadow: '#0d3694', pants: '#14213d', shoes: '#ffffff' }, frame);
        px(ctx, 8, 16 + hopY, '#ffffff', 3, 2);
        px(ctx, 13, 16 + hopY, '#ffffff', 3, 2);
        px(ctx, 11, 17 + hopY, '#e63946', 2, 2);
        px(ctx, 8, 19 + hopY, '#fb8500', 2, 2);
        px(ctx, 14, 19 + hopY, '#fb8500', 2, 1);
        px(ctx, 10, 21 + hopY, '#ffffff', 1, 2);
        px(ctx, 12, 21 + hopY, '#ffffff', 2, 2);
        drawEyes(ctx, hopY, '#241a16', '#1e1614');
        px(ctx, 6, 9 + hopY, '#14141d', 5, 4);
        px(ctx, 13, 9 + hopY, '#14141d', 5, 4);
        px(ctx, 11, 10 + hopY, '#8d99ae', 2, 1);
        px(ctx, 7, 10 + hopY, '#e2ac89', 3, 2);
        px(ctx, 14, 10 + hopY, '#e2ac89', 3, 2);
        px(ctx, 8, 10 + hopY, '#241a16', 2, 2);
        px(ctx, 14, 10 + hopY, '#241a16', 2, 2);
        px(ctx, 7, 10 + hopY, '#72efdd', 1, 1);
        px(ctx, 15, 10 + hopY, '#72efdd', 1, 1);
        px(ctx, 10, 13 + hopY, '#b57662', 4, 1);
        px(ctx, 6, 13 + hopY, '#3d302b', 1, 3);
        px(ctx, 17, 13 + hopY, '#3d302b', 1, 3);
        px(ctx, 7, 15 + hopY, '#3d302b', 10, 1);
        px(ctx, 5, 3 + hopY, OUT, 14, 4);
        px(ctx, 6, 3 + hopY, '#211b19', 12, 4);
        px(ctx, 8, 7 + hopY, '#211b19', 8, 1);
        px(ctx, 10, 4 + hopY, '#3a302c', 4, 1);
        break;
      }
      case 'acepedox': {
        drawBaseChibi(ctx, { skin: '#f0c4a8', skinShadow: '#d6a487', shirt: '#161821', shirtShadow: '#0d0e14', pants: '#1f2433', shoes: '#2b2d42' }, frame);
        px(ctx, 9, 17 + hopY, '#f0c4a8', 6, 1);
        px(ctx, 10, 17 + hopY, '#161821', 1, 2);
        px(ctx, 13, 17 + hopY, '#161821', 1, 2);
        drawEyes(ctx, hopY, '#48cae4', '#221a17');
        px(ctx, 16, 7 + hopY, '#ffffff', 1, 1);
        px(ctx, 16, 9 + hopY, '#dee2e6', 1, 1);
        px(ctx, 10, 14 + hopY, '#c47d74', 4, 1);
        px(ctx, 5, 2 + hopY, OUT, 14, 5);
        px(ctx, 6, 2 + hopY, '#221a17', 12, 5);
        px(ctx, 5, 5 + hopY, '#221a17', 2, 4);
        px(ctx, 17, 5 + hopY, '#221a17', 2, 4);
        px(ctx, 9, 3 + hopY, '#3d2f2a', 5, 1);
        break;
      }
      case 'negrito': {
        px(ctx, 3, 4 + hopY, OUT, 18, 17);
        px(ctx, 4, 4 + hopY, '#1a1414', 16, 16);
        drawBaseChibi(ctx, { skin: '#eac09e', skinShadow: '#cda07d', shirt: '#252836', shirtShadow: '#191b26', pants: '#161822', shoes: '#e5e5e5' }, frame);
        px(ctx, 10, 17 + hopY, '#14101c', 1, 2);
        px(ctx, 13, 17 + hopY, '#14101c', 1, 2);
        px(ctx, 11, 19 + hopY, '#b07d4f', 2, 2);
        px(ctx, 9, 21 + hopY, '#e63946', 6, 1);
        drawEyes(ctx, hopY, '#1f1615', '#1a1414');
        px(ctx, 10, 13 + hopY, '#d97770', 4, 1);
        px(ctx, 9, 15 + hopY, '#1a1414', 6, 2);
        px(ctx, 5, 3 + hopY, '#1a1414', 6, 4);
        px(ctx, 13, 3 + hopY, '#1a1414', 6, 4);
        px(ctx, 4, 6 + hopY, '#1a1414', 3, 14);
        px(ctx, 17, 6 + hopY, '#1a1414', 3, 14);
        px(ctx, 5, 9 + hopY, '#382a2a', 1, 5);
        px(ctx, 18, 9 + hopY, '#382a2a', 1, 5);
        break;
      }
      case 'letrel': {
        drawBaseChibi(ctx, { skin: '#d89d74', skinShadow: '#ba7e56', shirt: '#171720', shirtShadow: '#0f0f16', pants: '#782238', shoes: '#f0f4ff' }, frame);
        px(ctx, 8, 18 + hopY, '#ff75b5', 1, 1);
        px(ctx, 12, 18 + hopY, '#ff75b5', 1, 1);
        px(ctx, 15, 19 + hopY, '#ff75b5', 1, 1);
        px(ctx, 10, 20 + hopY, '#ff75b5', 1, 1);
        px(ctx, 14, 21 + hopY, '#ff75b5', 1, 1);
        px(ctx, 8, 21 + hopY, '#ff75b5', 1, 1);
        drawEyes(ctx, hopY, '#1a1414', '#1a1414');
        px(ctx, 9, 13 + hopY, '#7a3b36', 6, 2);
        px(ctx, 9, 13 + hopY, '#ffffff', 6, 1);
        px(ctx, 10, 15 + hopY, '#362926', 4, 1);
        px(ctx, 5, 3 + hopY, OUT, 14, 4);
        px(ctx, 5, 3 + hopY, '#18161c', 6, 5);
        px(ctx, 13, 3 + hopY, '#18161c', 6, 5);
        px(ctx, 5, 7 + hopY, '#18161c', 2, 3);
        px(ctx, 17, 7 + hopY, '#18161c', 2, 3);
        break;
      }
      case 'sumamaesnuestra': {
        drawBaseChibi(ctx, { skin: '#d9a179', skinShadow: '#bd835b', shirt: '#bfa58e', shirtShadow: '#a38870', pants: '#171821', shoes: '#1c1d26' }, frame);
        px(ctx, 11, 17 + hopY, '#1f2029', 2, 6);
        px(ctx, 9, 17 + hopY, '#a38870', 2, 2);
        px(ctx, 13, 17 + hopY, '#a38870', 2, 2);
        drawEyes(ctx, hopY, '#1a1414', '#1a1414');
        px(ctx, 9, 13 + hopY, '#2e2523', 5, 1);
        px(ctx, 10, 14 + hopY, '#b87664', 3, 1);
        px(ctx, 7, 15 + hopY, '#2e2523', 10, 1);
        px(ctx, 6, 2 + hopY, OUT, 12, 4);
        px(ctx, 6, 2 + hopY, '#16141a', 12, 4);
        px(ctx, 6, 6 + hopY, '#755c4f', 1, 3);
        px(ctx, 17, 6 + hopY, '#755c4f', 1, 3);
        px(ctx, 18, 20 + hopY, OUT, 6, 7);
        px(ctx, 19, 19 + hopY, '#8c6642', 2, 1);
        px(ctx, 19, 21 + hopY, '#dbb07f', 3, 5);
        px(ctx, 22, 21 + hopY, '#e63946', 1, 5);
        px(ctx, 19, 23 + hopY, '#14101c', 3, 1);
        break;
      }
      case 'haunted': {
        drawBaseChibi(ctx, { skin: '#eed0ba', skinShadow: '#d4b198', shirt: '#12131c', shirtShadow: '#0a0b10', pants: '#1a1c28', shoes: '#e9ecef' }, frame);
        px(ctx, 8, 15 + hopY, '#12131c', 8, 3);
        px(ctx, 9, 16 + hopY, '#232533', 1, 6);
        px(ctx, 14, 16 + hopY, '#232533', 1, 6);
        px(ctx, 9, 17 + hopY, '#dee2e6', 1, 2);
        px(ctx, 14, 17 + hopY, '#dee2e6', 1, 2);
        px(ctx, 10, 19 + hopY, '#dee2e6', 1, 1);
        px(ctx, 13, 19 + hopY, '#dee2e6', 1, 1);
        px(ctx, 10, 20 + hopY, '#adb5bd', 4, 1);
        px(ctx, 11, 19 + hopY, '#ffffff', 2, 3);
        drawEyes(ctx, hopY, '#1c1618', '#16141a');
        px(ctx, 6, 9 + hopY, '#15151f', 5, 4);
        px(ctx, 13, 9 + hopY, '#15151f', 5, 4);
        px(ctx, 11, 10 + hopY, '#15151f', 2, 1);
        px(ctx, 7, 10 + hopY, '#eed0ba', 3, 2);
        px(ctx, 14, 10 + hopY, '#eed0ba', 3, 2);
        px(ctx, 8, 10 + hopY, '#1c1618', 2, 2);
        px(ctx, 14, 10 + hopY, '#1c1618', 2, 2);
        px(ctx, 7, 10 + hopY, '#ffd166', 1, 1);
        px(ctx, 15, 10 + hopY, '#ffffff', 1, 1);
        px(ctx, 10, 14 + hopY, '#c98a82', 4, 1);
        px(ctx, 5, 2 + hopY, OUT, 14, 5);
        px(ctx, 5, 2 + hopY, '#14141c', 13, 5);
        px(ctx, 12, 1 + hopY, '#14141c', 6, 2);
        px(ctx, 5, 6 + hopY, '#14141c', 2, 4);
        px(ctx, 17, 5 + hopY, '#14141c', 3, 5);
        px(ctx, 10, 7 + hopY, '#14141c', 6, 1);
        px(ctx, 13, 3 + hopY, '#2b2d3d', 3, 1);
        break;
      }
      case 'muesii': {
        drawBaseChibi(ctx, { skin: '#e8b98f', skinShadow: '#cb9a6f', shirt: '#f4e3c1', shirtShadow: '#dcc79c', pants: '#6b4f2e', shoes: '#ffffff' }, frame);
        px(ctx, 9, 19 + hopY, '#b5833c', 1, 1);
        px(ctx, 12, 19 + hopY, '#8a5a2b', 1, 1);
        px(ctx, 14, 20 + hopY, '#b5833c', 1, 1);
        px(ctx, 10, 21 + hopY, '#8a5a2b', 1, 1);
        px(ctx, 13, 18 + hopY, '#8a5a2b', 1, 1);
        drawEyes(ctx, hopY, '#3a2418', '#3a2418');
        px(ctx, 7, 12 + hopY, '#d98e63', 2, 1);
        px(ctx, 15, 12 + hopY, '#d98e63', 2, 1);
        px(ctx, 10, 14 + hopY, '#c56b52', 4, 1);
        px(ctx, 5, 2 + hopY, OUT, 14, 5);
        px(ctx, 6, 2 + hopY, '#c98a3c', 12, 5);
        px(ctx, 5, 4 + hopY, '#c98a3c', 2, 4);
        px(ctx, 17, 4 + hopY, '#c98a3c', 2, 4);
        px(ctx, 8, 3 + hopY, '#e3b36a', 3, 1);
        px(ctx, 13, 3 + hopY, '#e3b36a', 2, 1);
        px(ctx, 11, 1 + hopY, '#c98a3c', 2, 1);
        px(ctx, 8, 7 + hopY, '#c98a3c', 1, 2);
        px(ctx, 15, 7 + hopY, '#c98a3c', 1, 2);
        break;
      }
      default: {
        drawBaseChibi(ctx, { skin: '#e2ac89', skinShadow: '#c58e6b', shirt: '#4cc9f0', pants: '#1d3557' }, frame);
        drawEyes(ctx, hopY);
      }
    }
    return canvas;
  }

  // Nuca (cabeza de espaldas): el piloto mira al frente, se ve el pelo por detrás.
  function renderHeadBack(id) {
    const h = HEADS[id] || { hair: '#222', skin: '#d9a179' };
    const c = document.createElement('canvas'); c.width = 24; c.height = 20;
    const ctx = c.getContext('2d');
    const hair = h.hair, skin = h.skin;
    px(ctx, 6, 4, OUT, 12, 13); px(ctx, 5, 5, OUT, 14, 11);
    px(ctx, 4, 9, OUT, 2, 4); px(ctx, 18, 9, OUT, 2, 4);
    px(ctx, 5, 10, skin, 1, 2); px(ctx, 18, 10, skin, 1, 2);
    px(ctx, 6, 5, hair, 12, 11);
    px(ctx, 5, 2, OUT, 14, 3); px(ctx, 6, 2, hair, 12, 3);
    if (h.long) {
      px(ctx, 4, 12, OUT, 3, 7); px(ctx, 17, 12, OUT, 3, 7);
      px(ctx, 4, 12, hair, 3, 7); px(ctx, 17, 12, hair, 3, 7);
      px(ctx, 6, 16, hair, 12, 3);
    }
    px(ctx, 8, 14, skin, 8, 2); // nuca (piel)
    if (h.fade) { px(ctx, 5, 11, '#6b5244', 1, 3); px(ctx, 18, 11, '#6b5244', 1, 3); }
    px(ctx, 9, 5, 'rgba(255,255,255,0.12)', 6, 1); // brillo del pelo
    return c;
  }

  const cache = {};
  CHARACTERS.forEach((ch) => {
    const f0 = renderCharacterGrid(ch.id, 0);
    const f1 = renderCharacterGrid(ch.id, 1);
    const big = document.createElement('canvas');
    big.width = 96;
    big.height = 112;
    const bctx = big.getContext('2d');
    bctx.imageSmoothingEnabled = false;
    bctx.drawImage(f0, 0, 0, 96, 112);
    cache[ch.id] = { ...ch, frames: [f0, f1], headBack: renderHeadBack(ch.id), dataUrl: big.toDataURL('image/png') };
  });

  window.SpriteBank = {
    CHARACTERS,
    get(id) {
      return cache[id] || cache[CHARACTERS[0].id];
    },
    getDataUrl(id) {
      return (cache[id] || cache[CHARACTERS[0].id]).dataUrl;
    },
    draw(ctx, id, cx, bottomY, scale = 2.2, frame = 0) {
      const sp = cache[id] || cache[CHARACTERS[0].id];
      const img = sp.frames[frame % 2];
      const w = 24 * scale;
      const h = 28 * scale;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, Math.round(cx - w / 2), Math.round(bottomY - h), Math.round(w), Math.round(h));
      ctx.restore();
    },
    // Dibuja SOLO la cabeza de frente (parte superior del sprite).
    drawHead(ctx, id, cx, bottomY, scale = 2, frame = 0) {
      const sp = cache[id] || cache[CHARACTERS[0].id];
      const img = sp.frames[frame % 2];
      const sw = 24, sh = 17;
      const w = sw * scale, h = sh * scale;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, sw, sh,
        Math.round(cx - w / 2), Math.round(bottomY - h), Math.round(w), Math.round(h));
      ctx.restore();
    },
    // Dibuja la NUCA (cabeza de espaldas), para el piloto visto desde atrás.
    drawHeadBack(ctx, id, cx, bottomY, scale = 2) {
      const sp = cache[id] || cache[CHARACTERS[0].id];
      const img = sp.headBack;
      const w = 24 * scale, h = 20 * scale;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, Math.round(cx - w / 2), Math.round(bottomY - h), Math.round(w), Math.round(h));
      ctx.restore();
    },
  };
})();
