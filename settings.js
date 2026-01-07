

document.addEventListener('DOMContentLoaded', () => {
    const showSimpleNamesCheckbox = document.getElementById('showSimpleNames');
    const ignoreListTextarea = document.getElementById('ignoreList');
    const saveSettingsBtn = document.getElementById('saveSettingsBtn');
    const clearDataBtn = document.getElementById('clearDataBtn');
    const statusMessage = document.getElementById('statusMessage');

    
    function loadSettings() {
        chrome.storage.sync.get(['ignoreList', 'showSimpleNames'], (result) => {
            if (result.ignoreList) {
                ignoreListTextarea.value = result.ignoreList.join('\n');
            }
            if (result.showSimpleNames) {
                showSimpleNamesCheckbox.checked = result.showSimpleNames;
            }
        });
    }

    
    function saveSettings() {
        const ignoreList = ignoreListTextarea.value.split('\n').map(s => s.trim()).filter(Boolean);
        const showSimpleNames = showSimpleNamesCheckbox.checked;

        chrome.storage.sync.set({ ignoreList, showSimpleNames }, () => {
            statusMessage.textContent = 'Settings saved!';
            statusMessage.style.opacity = '1';
            setTimeout(() => {
                statusMessage.style.opacity = '0';
            }, 2000);
        });
    }

   
    function clearAllData() {
        if (confirm('Are you sure you want to clear all your tracked data? This cannot be undone.')) {
            chrome.storage.local.clear(() => {
                alert('All tracking data has been cleared.');
            });
        }
    }

    saveSettingsBtn.addEventListener('click', saveSettings);
    clearDataBtn.addEventListener('click', clearAllData);
    
 
    showSimpleNamesCheckbox.addEventListener('change', saveSettings);

    loadSettings();
});
