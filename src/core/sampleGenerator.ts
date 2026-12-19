/**
 * Generates a crisp, transparent-background anime-style full-body illustration
 * directly via HTML5 Canvas 2D so users can immediately test 80-layer Rig Cutting
 * without external network requests.
 */
export function generateSampleAnimeCharacter(
  width = 720,
  height = 1080
): { imageData: ImageData; dataUrl: string } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.scale(width / 720, height / 1080);

  // 1. Back hair (wide flowing silhouette)
  ctx.fillStyle = '#1e2749';
  ctx.beginPath();
  ctx.moveTo(210, 120);
  ctx.quadraticCurveTo(140, 260, 155, 420);
  ctx.lineTo(240, 390);
  ctx.lineTo(480, 390);
  ctx.lineTo(565, 420);
  ctx.quadraticCurveTo(580, 260, 510, 120);
  ctx.quadraticCurveTo(360, 35, 210, 120);
  ctx.closePath();
  ctx.fill();

  // Back hair highlight gradient
  ctx.fillStyle = '#2b3a67';
  ctx.beginPath();
  ctx.ellipse(360, 130, 135, 85, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Legs & Shoes (lower body)
  // Left leg
  ctx.fillStyle = '#fde2d2';
  ctx.fillRect(272, 600, 56, 260);
  // Right leg
  ctx.fillRect(392, 600, 56, 260);

  // Knees subtle shadow
  ctx.fillStyle = '#f5c7b2';
  ctx.beginPath();
  ctx.ellipse(300, 775, 18, 12, 0, 0, Math.PI * 2);
  ctx.ellipse(420, 775, 18, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Thigh-high socks
  ctx.fillStyle = '#161b33';
  ctx.fillRect(270, 785, 60, 175);
  ctx.fillRect(390, 785, 60, 175);
  // Sock cyan trim
  ctx.fillStyle = '#00f2ff';
  ctx.fillRect(270, 788, 60, 10);
  ctx.fillRect(390, 788, 60, 10);

  // Shoes
  ctx.fillStyle = '#0f1322';
  ctx.beginPath();
  ctx.roundRect(245, 955, 92, 65, [18, 18, 10, 10]);
  ctx.roundRect(383, 955, 92, 65, [18, 18, 10, 10]);
  ctx.fill();
  ctx.fillStyle = '#ff0055';
  ctx.fillRect(250, 1002, 84, 12);
  ctx.fillRect(388, 1002, 84, 12);

  // 3. Pleated Skirt
  ctx.fillStyle = '#252b48';
  ctx.beginPath();
  ctx.moveTo(275, 535);
  ctx.lineTo(445, 535);
  ctx.lineTo(495, 665);
  ctx.lineTo(225, 665);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#00f2ff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(232, 650);
  ctx.lineTo(488, 650);
  ctx.stroke();

  // 4. Arms & Hands
  ctx.strokeStyle = '#fde2d2';
  ctx.lineCap = 'round';
  ctx.lineWidth = 38;
  // Left arm
  ctx.beginPath();
  ctx.moveTo(265, 372);
  ctx.lineTo(185, 485);
  ctx.lineTo(148, 595);
  ctx.stroke();
  // Right arm
  ctx.beginPath();
  ctx.moveTo(455, 372);
  ctx.lineTo(535, 485);
  ctx.lineTo(572, 595);
  ctx.stroke();

  // Hands & fingers
  ctx.fillStyle = '#fde2d2';
  ctx.beginPath();
  ctx.arc(140, 615, 22, 0, Math.PI * 2);
  ctx.arc(580, 615, 22, 0, Math.PI * 2);
  ctx.fill();
  // Sleeves
  ctx.fillStyle = '#2a3252';
  ctx.beginPath();
  ctx.moveTo(255, 345);
  ctx.lineTo(285, 385);
  ctx.lineTo(220, 455);
  ctx.lineTo(190, 420);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(465, 345);
  ctx.lineTo(435, 385);
  ctx.lineTo(500, 455);
  ctx.lineTo(530, 420);
  ctx.closePath();
  ctx.fill();

  // 5. Neck & Torso Jacket
  ctx.fillStyle = '#fde2d2';
  ctx.fillRect(334, 290, 52, 65);
  ctx.fillStyle = '#f2c1aa';
  ctx.beginPath();
  ctx.ellipse(360, 314, 26, 12, 0, 0, Math.PI);
  ctx.fill();

  // Shirt & Jacket
  ctx.fillStyle = '#eef2ff';
  ctx.beginPath();
  ctx.moveTo(270, 345);
  ctx.lineTo(450, 345);
  ctx.lineTo(438, 540);
  ctx.lineTo(282, 540);
  ctx.closePath();
  ctx.fill();

  // Jacket sides
  ctx.fillStyle = '#1b223c';
  ctx.beginPath();
  ctx.moveTo(265, 342);
  ctx.lineTo(328, 342);
  ctx.lineTo(322, 545);
  ctx.lineTo(272, 545);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(392, 342);
  ctx.lineTo(455, 342);
  ctx.lineTo(448, 545);
  ctx.lineTo(398, 545);
  ctx.closePath();
  ctx.fill();

  // Ribbon / Collar Tie
  ctx.fillStyle = '#ff0055';
  ctx.beginPath();
  ctx.moveTo(360, 345);
  ctx.lineTo(325, 385);
  ctx.lineTo(360, 398);
  ctx.lineTo(395, 385);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(360, 380);
  ctx.lineTo(340, 445);
  ctx.lineTo(360, 435);
  ctx.lineTo(380, 445);
  ctx.closePath();
  ctx.fill();

  // 6. Ears & Head / Face
  ctx.fillStyle = '#fde2d2';
  ctx.beginPath();
  ctx.ellipse(255, 228, 16, 26, -0.15, 0, Math.PI * 2);
  ctx.ellipse(465, 228, 16, 26, 0.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(260, 145);
  ctx.quadraticCurveTo(260, 95, 360, 95);
  ctx.quadraticCurveTo(460, 95, 460, 145);
  ctx.lineTo(455, 245);
  ctx.quadraticCurveTo(445, 298, 360, 308);
  ctx.quadraticCurveTo(275, 298, 265, 245);
  ctx.closePath();
  ctx.fill();

  // 7. Facial Features: Blush, Nose, Mouth, Eyes, Brows
  // Blush
  ctx.fillStyle = 'rgba(255, 85, 130, 0.35)';
  ctx.beginPath();
  ctx.ellipse(295, 248, 22, 10, 0, 0, Math.PI * 2);
  ctx.ellipse(425, 248, 22, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyes (left & right)
  const drawEye = (cx: number, cy: number) => {
    // Sclera
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 28, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Iris
    ctx.fillStyle = '#00b8d4';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, 16, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    ctx.fillStyle = '#0d1b3e';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, 8, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eye Highlight
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - 6, cy - 5, 5, 0, Math.PI * 2);
    ctx.arc(cx + 6, cy + 7, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Upper Eyelash
    ctx.strokeStyle = '#111629';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy + 2, 29, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();

    // Eyelid Crease
    ctx.strokeStyle = '#c98e77';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 33, Math.PI * 1.2, Math.PI * 1.8);
    ctx.stroke();
  };

  drawEye(308, 218);
  drawEye(412, 218);

  // Eyebrows
  ctx.strokeStyle = '#253159';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(280, 184);
  ctx.quadraticCurveTo(308, 176, 332, 186);
  ctx.moveTo(388, 186);
  ctx.quadraticCurveTo(412, 176, 440, 184);
  ctx.stroke();

  // Nose
  ctx.fillStyle = '#d4947b';
  ctx.beginPath();
  ctx.arc(360, 244, 3, 0, Math.PI * 2);
  ctx.fill();

  // Mouth
  ctx.strokeStyle = '#b55264';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(344, 266);
  ctx.quadraticCurveTo(360, 276, 376, 266);
  ctx.stroke();

  // 8. Side Hair, Crown, Bangs & Ahoge (Top-most)
  ctx.fillStyle = '#2c3d73';
  // Side locks
  ctx.beginPath();
  ctx.moveTo(255, 130);
  ctx.quadraticCurveTo(215, 220, 228, 325);
  ctx.quadraticCurveTo(255, 280, 265, 195);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(465, 130);
  ctx.quadraticCurveTo(505, 220, 492, 325);
  ctx.quadraticCurveTo(465, 280, 455, 195);
  ctx.closePath();
  ctx.fill();

  // Crown & Front Bangs
  ctx.fillStyle = '#334887';
  ctx.beginPath();
  ctx.moveTo(248, 155);
  ctx.quadraticCurveTo(265, 72, 360, 72);
  ctx.quadraticCurveTo(455, 72, 472, 155);
  ctx.lineTo(445, 200);
  ctx.lineTo(420, 150);
  ctx.lineTo(395, 205);
  ctx.lineTo(360, 150);
  ctx.lineTo(325, 205);
  ctx.lineTo(300, 150);
  ctx.lineTo(275, 200);
  ctx.closePath();
  ctx.fill();

  // Ahoge strand on very top
  ctx.fillStyle = '#3d56a3';
  ctx.beginPath();
  ctx.moveTo(355, 76);
  ctx.quadraticCurveTo(335, 22, 395, 18);
  ctx.quadraticCurveTo(365, 38, 372, 76);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  const imageData = ctx.getImageData(0, 0, width, height);
  const dataUrl = canvas.toDataURL('image/png');
  return { imageData, dataUrl };
}
