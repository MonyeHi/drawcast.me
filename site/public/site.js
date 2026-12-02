// Starts the video with sound, unless the visitor prefers reduced motion, and copies the connector URL.
// If the browser blocks sound, the video waits for the visitor to press play. It never starts muted.
const video = document.getElementById("video");
const button = document.getElementById("copy");
const prompt = document.getElementById("prompt").textContent;
const status = document.getElementById("status");

if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  video.play().catch(() => {}); // the browser blocked it, so the visitor can press play
}

const label = button.textContent;
let reset;
button.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(prompt);
  } catch {
    window.prompt(button.dataset.manual, prompt); // copying is blocked, so show the text to copy by hand
    return;
  }
  clearTimeout(reset);
  button.textContent = status.textContent = button.dataset.copied;
  reset = setTimeout(() => {
    button.textContent = label;
    status.textContent = "";
  }, 4000);
});
