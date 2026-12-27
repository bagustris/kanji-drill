// Drawing area for writing practice (書く). It only draws: nothing here
// recognises, stores or grades what was written. The learner compares it with
// the model after the reveal and grades themselves.

const WritingPad = (() => {
  // Drawn in a fixed square, whatever size the canvas has on screen.
  const SIZE = 600;
  const LINE_WIDTH = 22;

  // `canvas`: the drawing surface. `onChange(isEmpty)`: called after each
  // change, so the caller can enable its undo/clear buttons.
  function create(canvas, onChange = () => {}) {
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    let strokes = [];
    let current = null;
    let pointerId = null;

    // Read when drawing, so ink follows the light or dark theme.
    const ink = () => getComputedStyle(canvas).color;

    function pointAt(e) {
      const box = canvas.getBoundingClientRect();
      return { x: ((e.clientX - box.left) / box.width) * SIZE, y: ((e.clientY - box.top) / box.height) * SIZE };
    }

    function drawStroke(points) {
      ctx.strokeStyle = ink();
      ctx.fillStyle = ink();
      ctx.lineWidth = LINE_WIDTH;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      if (points.length === 1) {
        ctx.arc(points[0].x, points[0].y, LINE_WIDTH / 2, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      ctx.moveTo(points[0].x, points[0].y);
      points.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
      ctx.stroke();
    }

    function redraw() {
      ctx.clearRect(0, 0, SIZE, SIZE);
      strokes.forEach(drawStroke);
      onChange(strokes.length === 0);
    }

    canvas.addEventListener('pointerdown', (e) => {
      // One finger or the main mouse button writes. A palm or second finger
      // landing mid-stroke must not break it.
      if (pointerId !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      pointerId = e.pointerId;
      canvas.setPointerCapture(pointerId);
      current = [pointAt(e)];
      strokes.push(current);
      redraw();
    });

    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointerId) return;
      const moves = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      (moves.length > 0 ? moves : [e]).forEach((move) => current.push(pointAt(move)));
      redraw();
    });

    // Pointer events do the drawing. Without this a quick stroke is also a
    // scroll gesture, and the browser swallows a tap on a button right after it.
    canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

    const finish = (e) => { if (e.pointerId === pointerId) { pointerId = null; current = null; } };
    canvas.addEventListener('pointerup', finish);
    canvas.addEventListener('pointercancel', finish);
    canvas.addEventListener('lostpointercapture', finish);

    function clear() {
      strokes = [];
      pointerId = null;
      current = null;
      redraw();
    }

    function undo() {
      if (pointerId !== null) return;
      strokes.pop();
      redraw();
    }

    clear();
    return { clear, undo, isEmpty: () => strokes.length === 0 };
  }

  return { create };
})();
