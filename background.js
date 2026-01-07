
const ALARM_NAME = 'tab-timer-alarm';
let windowStates = {};
let liveTimer = null;
let settings = { 
    ignoreList: []
};
let isPopupOpen = false; 


async function loadSettings() {
    const result = await chrome.storage.sync.get(['ignoreList']);
    settings.ignoreList = result.ignoreList || [];
}


chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'sync') {
        loadSettings();
    }
});


function getTodayDateString() {
    const today = new Date();
    const year = today.getFullYear();
    const month = (today.getMonth() + 1).toString().padStart(2, '0');
    const day = today.getDate().toString().padStart(2, '0');
    return `${year}-${month}-${day}`;
}


function getProcessedHostname(url) {
    if (!url || !(url.startsWith('http:') || url.startsWith('https:'))) {
        return null;
    }

    try {
        const hostname = new URL(url).hostname;

        
        if (settings.ignoreList.includes(hostname)) {
            return null;
        }
        return hostname;

    } catch (error) {
        return null;
    }
}


async function checkAllWindowsMinimizedAndPause() {
    const windows = await chrome.windows.getAll();
    const allMinimized = windows.length > 0 && windows.every(win => win.state === 'minimized');
    if (allMinimized) {
        await stopLiveTimer();
    } else {
        
        const focusedWin = windows.find(win => win.focused && win.state !== 'minimized');
        if (focusedWin) {
            const state = windowStates[focusedWin.id];
            await startLiveTimer(state?.hostname);
        }
    }
}


async function stopLiveTimer() {
    await chrome.alarms.clear(ALARM_NAME);
    if (liveTimer) {
        const { hostname, startTime } = liveTimer;
        const timeSpent = Math.round((Date.now() - startTime) / 1000);
        if (timeSpent > 0) {
            const todayStr = getTodayDateString();
            const data = await chrome.storage.local.get([hostname]);
            const siteData = data[hostname] || {};
            siteData[todayStr] = (siteData[todayStr] || 0) + timeSpent;
            await chrome.storage.local.set({ [hostname]: siteData });
        }
        liveTimer = null;
    }
}

async function startLiveTimer(hostname) {
    await stopLiveTimer();
    if (hostname) {
        liveTimer = { startTime: Date.now(), hostname };
        chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.4 });
    }
}

async function handleTabChange(tabId, windowId) {
    try {
        const tab = await chrome.tabs.get(tabId);
        const hostname = getProcessedHostname(tab?.url); 
        windowStates[windowId] = { tabId, hostname };
        const win = await chrome.windows.get(windowId);
        if (win.focused) {
            await startLiveTimer(hostname);
        } else {
            await stopLiveTimer();
        }
    } catch (error) {
        await stopLiveTimer();
        delete windowStates[windowId];
    }
}


chrome.tabs.onActivated.addListener((activeInfo) => handleTabChange(activeInfo.tabId, activeInfo.windowId));
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (tab.active && changeInfo.url) handleTabChange(tabId, tab.windowId);
});
chrome.tabs.onRemoved.addListener(async (tabId, removeInfo) => {
    const state = windowStates[removeInfo.windowId];
    if (state && state.tabId === tabId) {
        await stopLiveTimer();
        delete windowStates[removeInfo.windowId];
    }
});
chrome.windows.onFocusChanged.addListener(async (windowId) => {
    await checkAllWindowsMinimizedAndPause();
    
    if (windowId === chrome.windows.WINDOW_ID_NONE && !isPopupOpen) {
        await stopLiveTimer();
    } else if (windowId !== chrome.windows.WINDOW_ID_NONE) {
        const state = windowStates[windowId];
        await startLiveTimer(state?.hostname);
    }
});


chrome.windows.onBoundsChanged.addListener(async (window) => {
    await checkAllWindowsMinimizedAndPause();
});
chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === ALARM_NAME && liveTimer) {
        
        const currentHostname = liveTimer.hostname;
        await stopLiveTimer();
        await startLiveTimer(currentHostname);
    }
});


chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.type === 'POPUP_OPEN') {
        isPopupOpen = true;
        return;
    }
    if (request.type === 'POPUP_CLOSE') {
        isPopupOpen = false;
        return;
    }
    if (request.type === 'GET_DISPLAY_DATA') {
        (async () => {
            const { daysFilter } = request;
            const storedItems = await chrome.storage.local.get(null);
            const today = new Date();
            const processedData = Object.entries(storedItems).map(([hostname, dailyData]) => {
                let totalTime = 0;
                
                if (typeof dailyData === 'object' && dailyData !== null) {
                    for (const dateStr in dailyData) {
                        const date = new Date(dateStr);
                        const diffDays = (today - date) / (1000 * 60 * 60 * 24);
                        if (daysFilter === 0 || diffDays < daysFilter) {
                            totalTime += dailyData[dateStr];
                        }
                    }
                }
                return { hostname, time: totalTime };
            }).filter(item => item.time > 0);

            let activeHostname = null;
            if (liveTimer && daysFilter === 1) {
                activeHostname = liveTimer.hostname;
                const elapsedSeconds = (Date.now() - liveTimer.startTime) / 1000;
                let site = processedData.find(s => s.hostname === activeHostname);
                if (site) {
                    site.time += elapsedSeconds;
                } else {
                    processedData.push({ hostname: activeHostname, time: elapsedSeconds });
                }
            }
            
            processedData.sort((a, b) => b.time - a.time);
            sendResponse({ siteData: processedData, activeHostname });
        })();
        return true;
    }

    if (request.type === 'GET_WEEKLY_DATA') {
        (async () => {
            const storedItems = await chrome.storage.local.get(null);
            const today = new Date();
            
            const dayOfWeek = (today.getDay() + 6) % 7; 
            
            const monday = new Date(today);
            monday.setDate(today.getDate() - dayOfWeek);
            monday.setHours(0, 0, 0, 0);

            const weeklyTotals = Array(7).fill(0);

            Object.entries(storedItems).forEach(([hostname, dailyData]) => {
                if (typeof dailyData !== 'object' || dailyData === null) return;

                Object.entries(dailyData).forEach(([dateStr, time]) => {
                    const entryDate = new Date(dateStr);
                    if (entryDate >= monday) {
                        const entryDayOfWeek = (entryDate.getDay() + 6) % 7;
                        if (typeof time === 'number') {
                             weeklyTotals[entryDayOfWeek] += time;
                        }
                    }
                });
            });

            if (liveTimer) {
                const elapsedSeconds = (Date.now() - liveTimer.startTime) / 1000;
                weeklyTotals[dayOfWeek] += elapsedSeconds;
            }

            sendResponse({ weeklyData: weeklyTotals });
        })();
        return true;
    }
});


loadSettings();