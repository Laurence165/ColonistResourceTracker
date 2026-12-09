chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch(console.error)

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'COLONIST_TRACKER_TAB' && sender.tab?.id !== undefined) {
    sendResponse({ tabId: sender.tab.id })
  }
})

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.local.remove(`colonistTracker:${tabId}`).catch(console.error)
})
