(function () {
  const launchBtn = document.getElementById("launchTrialBtn");
  if (window.location.protocol === "file:" && launchBtn) {
    launchBtn.href = "https://madebymatt.uk/Matt-s-Apps-/Data_Manager_Studio.html?edition=trial";
  }
  const copyBtn = document.getElementById("copyLinkBtn");
  const toast = document.getElementById("toast");
  const shareUrl = "https://madebymatt.uk/Matt-s-Apps-/Data_Manager_Studio_Trial.html";
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(window.__t);
    window.__t = setTimeout(() => toast.classList.remove("show"), 2600);
  }
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast("Trial link copied to clipboard");
      } catch (err) {
        showToast("Share link: " + shareUrl);
      }
    });
  }
})();
