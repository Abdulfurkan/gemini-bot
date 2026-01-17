// Background Service Worker - Tab Management & Coordination

let geminiTabs = [];
let isRunning = false;
let currentImageIndex = 0;
let totalImages = 0;
let tabResolvers = {}; // Store promise resolvers for each tab
let promptCounts = 0;

// Message listener
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "START_GENERATION") {
    promptCounts = message.data.prompts.length;
    // console.log(promptCounts);
    startGeneration(message.data);
  }

  if (message.action === "STOP_GENERATION") {
    stopGeneration();
  }

  // Listen for content script updates
  if (message.action === "CONTENT_LOG") {
    sendLogToPopup(message.text, message.type);
  }

  if (message.action === "TASK_COMPLETE") {
    handleTaskComplete(sender.tab.id, message.data);
  }

  if (message.action === "TASK_ERROR") {
    handleTaskError(sender.tab.id, message.error);
  }

  if (message.action === "DOWNLOAD_IMAGE") {
    // Download image with custom filename
    chrome.downloads.download({
      url: message.url,
      filename: message.filename,
      saveAs: false,
    });
  }

  if (message.action === "ACTIVATE_ME") {
    // Activate the tab that sent this message
    chrome.tabs.update(sender.tab.id, { active: true });

  }

  if (message.action === "GET_TAB_ID") {
    sendResponse(sender.tab?.id);
  }

  if (message.action === "WAIT_FOR_DOWNLOAD") {
    const tabId = sender.tab.id;
    const customFilename = message.filename; // Get custom filename from content script
    const timeout = 6000;

    let responded = false;

    const timer = setTimeout(() => {
      if (responded) return;
      responded = true;
      chrome.downloads.onCreated.removeListener(listener);
      sendResponse({ success: false });
    }, timeout);

    function listener(downloadItem) {
      if (responded) return;
      if (!downloadItem) return;

      responded = true;
      clearTimeout(timer);
      chrome.downloads.onCreated.removeListener(listener);

      // Cancel the original download
      chrome.downloads.cancel(downloadItem.id, () => {
        // Re-download with custom filename
        chrome.downloads.download({
          url: downloadItem.url,
          filename: customFilename,
          saveAs: false
        }, (newDownloadId) => {
          if (chrome.runtime.lastError) {
            sendResponse({ success: false, error: chrome.runtime.lastError.message });
          } else {
            sendResponse({ success: true, downloadId: newDownloadId });
          }
        });
      });
    }

    chrome?.downloads?.onCreated?.addListener(listener);
    return true; // keep port open
  }
});

// Start Generation Process
async function startGeneration(data) {
  if (isRunning) return;

  isRunning = true;
  totalImages = data.imageCount;
  currentImageIndex = 0;

  sendLogToPopup(`🔧 Opening ${promptCounts} Gemini tabs...`, "info");

  try {

    await openTabs()

    // Start processing images
    await processNextImage();
  } catch (error) {
    sendLogToPopup(`❌ Error opening tabs: ${error.message}`, "error");
    sendErrorToPopup(error.message);
    stopGeneration();
  }
}

function waitForTabsReady(
  tabIds,
  { timeout = 15000, pollInterval = 500 } = {}
) {
  return new Promise((resolve, reject) => {
    const start = Date.now();

    async function checkTabs() {
      for (const tabId of tabIds) {
        try {
          const tab = await chrome.tabs.get(tabId);
          if (!tab || tab.status !== "complete") return retry();

          // if more sensitive case

          // const response = await chrome.tabs.sendMessage(tabId, {
          //   action: "CHECK_TAB_READY"
          // });

          // if (!response || response.ready !== true || response.loading !== false) {
          //   return retry();
          // }
        } catch (err) {
          return retry();
        }
      }

      // ✅ All tabs ready
      resolve(true);
    }

    function retry() {
      if (Date.now() - start > timeout) {
        reject(new Error("Timeout: Not all tabs became ready"));
        return;
      }
      setTimeout(checkTabs, pollInterval);
    }

    checkTabs();
  });
}

async function openTabs() {
  geminiTabs = [];
  for (let i = 0; i < promptCounts; i++) {
    const tab = await chrome.tabs.create({
      url: "https://gemini.google.com/app",
      active: false,
    });
    geminiTabs.push(tab.id);
    sendLogToPopup(
      `✅ Tab ${i + 1}/${promptCounts} opened (Prompt ${i + 1})`,
      "success"
    );

    // Wait a bit between tab openings to avoid detection
    const staggerDelay = Math.floor(Math.random() * 2000) + 2000;
    await sleep(staggerDelay);
  }

  sendLogToPopup("⏳ Waiting for Gemini pages to load...", "info");

  await waitForTabsReady(geminiTabs);

  sendLogToPopup("✅ All tabs ready!", "success");
}

async function closeTabs() {
  geminiTabs.forEach((tabId) => {
    chrome.tabs.remove(tabId).catch(() => { });
  });
}

// Process Next Image
async function processNextImage() {
  if (!isRunning || currentImageIndex === totalImages) {
    // All done
    sendLogToPopup("🎉 All images processed!", "success");
    sendMessageToPopup({ action: "COMPLETE" });
    stopGeneration();
    return;
  }

  if (currentImageIndex > 0) {
    await closeTabs()
    await openTabs()
  }

  const imageNumber = currentImageIndex + 1;
  sendLogToPopup(`\n${"=".repeat(50)}`, "info");
  sendLogToPopup(
    `🖼️  PROCESSING IMAGE ${imageNumber}/${totalImages}`,
    "success"
  );
  sendLogToPopup(`${"=".repeat(50)}`, "info");
  sendStatusToPopup(`Processing image ${imageNumber}/${totalImages}...`);

  try {
    // Get image and prompts from storage
    const { images, prompts } = await chrome.storage.local.get([
      "images",
      "prompts",
    ]);
    const currentImage = images[currentImageIndex];

    sendLogToPopup(`📤 Sending to all ${promptCounts} tabs...`, "info");

    // Send task to all tabs in parallel
    const tabPromises = geminiTabs.map((tabId, index) => {
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error("Tab timeout - took too long"));
        }, 900000); // 5 minute timeout per tab

        // Store resolver for this tab
        tabResolvers[tabId] = (success, error) => {
          clearTimeout(timeout);
          if (success) {
            resolve();
          } else {
            reject(new Error(error));
          }
        };

        // Send message to tab
        sendLogToPopup(`  → Tab ${index + 1}: Starting...`, "info");
        chrome.tabs.sendMessage(tabId, {
          action: "GENERATE_IMAGE",
          data: {
            image: currentImage,
            prompt: prompts[index],
            promptIndex: index + 1,
            imageIndex: currentImageIndex,
            imageName: currentImage.name,
          },
        });
      });
    });

    // Wait for ALL tabs to complete
    try {
      await Promise.all(tabPromises);
      sendLogToPopup(`✅ All tabs complete!`, "success");
    } catch (error) {
      sendLogToPopup(`❌ One or more tabs failed: ${error.message}`, "error");
      // throw error;
    } finally {
      // Cleanup all resolvers
      geminiTabs.forEach((tabId) => delete tabResolvers[tabId]);
    }

    sendLogToPopup(
      `✅ Image ${imageNumber} complete (${promptCounts} variations generated)`,
      "success"
    );

    // Move to next image
    currentImageIndex++;

    // Wait before next image to ensure all tabs are ready with new chat
    if (currentImageIndex < totalImages) {
      sendLogToPopup(`⏳ Preparing for next image...`, "info");
      await sleep(3000);
    }

    // Process next image
    await processNextImage();
  } catch (error) {
    sendLogToPopup(
      `❌ Error processing image ${imageNumber}: ${error.message}`,
      "error"
    );
    sendErrorToPopup(error.message);
  }
}

// Stop Generation
function stopGeneration() {
  isRunning = false;
  currentImageIndex = 0;

  // Optionally close tabs
  geminiTabs.forEach((tabId) => {
    chrome.tabs.remove(tabId).catch(() => { });
  });

  sendLogToPopup("⏹️  Bot stopped", "warning");
}

// Helper: Sleep
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Helper: Send log to popup
function sendLogToPopup(text, type = "info") {
  chrome.runtime
    .sendMessage({
      action: "LOG",
      text: text,
      type: type,
    })
    .catch(() => { }); // Ignore if popup is closed
}

// Helper: Send status to popup
function sendStatusToPopup(text) {
  chrome.runtime
    .sendMessage({
      action: "STATUS",
      text: text,
    })
    .catch(() => { });
}

// Helper: Send error to popup
function sendErrorToPopup(text) {
  chrome.runtime
    .sendMessage({
      action: "ERROR",
      text: text,
    })
    .catch(() => { });
}

// Helper: Send generic message to popup
function sendMessageToPopup(message) {
  chrome.runtime.sendMessage(message).catch(() => { });
}

// Handle task complete from content script
function handleTaskComplete(tabId, data) {
  const tabIndex = geminiTabs.indexOf(tabId);
  sendLogToPopup(
    `  ✓ Tab ${tabIndex + 1} (Prompt ${tabIndex + 1}): Generated & downloaded`,
    "success"
  );

  // Resolve the promise for this tab
  if (tabResolvers[tabId]) {
    tabResolvers[tabId](true);
  }
}

// Handle task error from content script
function handleTaskError(tabId, error) {
  const tabIndex = geminiTabs.indexOf(tabId);
  sendLogToPopup(`  ✗ Tab ${tabIndex + 1} error: ${error}`, "error");

  // Reject the promise for this tab
  if (tabResolvers[tabId]) {
    tabResolvers[tabId](false, error);
  }
}
