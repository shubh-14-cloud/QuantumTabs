

document.addEventListener('DOMContentLoaded', () => {
   
    chrome.runtime.sendMessage({ type: 'POPUP_OPEN' });
    
    const settingsBtn = document.getElementById('settingsBtn');
    const timeFrameSelector = document.getElementById('timeFrameSelector');
    const tabList = document.getElementById('tabList');
    const noChartData = document.getElementById('noChartData');
    const chartsContainer = document.getElementById('chartsContainer');
    const totalTimeDisplay = document.getElementById('totalTimeDisplay');
    const weeklyView = document.getElementById('weeklyView');
    const weeklyChartContainer = document.getElementById('weeklyChartContainer');
    const noWeeklyData = document.getElementById('noWeeklyData');

   
    let pieChartInstance = null;
    let barChartInstance = null;
    let weeklyBarChartInstance = null;
    let tickingInterval = null;
    let currentDaysFilter = 1;
    let settings = { showSimpleNames: false }; 

   
    window.addEventListener('unload', () => {
        if (tickingInterval) clearInterval(tickingInterval);
        
        chrome.runtime.sendMessage({ type: 'POPUP_CLOSE' });
    });

    
    async function initialize() {
        await loadPopupSettings();
        masterUpdate();
        tickingInterval = setInterval(masterUpdate, 1000);
        addEventListeners();
    }

    
    async function loadPopupSettings() {
        const result = await chrome.storage.sync.get(['showSimpleNames']);
        settings.showSimpleNames = result.showSimpleNames || false;
    }

    
    chrome.storage.onChanged.addListener((changes, namespace) => {
        if (namespace === 'sync' && 'showSimpleNames' in changes) {
            settings.showSimpleNames = changes.showSimpleNames.newValue || false;
            masterUpdate(); 
        }
    });

    
    async function masterUpdate() {
        try {
            const response = await chrome.runtime.sendMessage({ type: 'GET_DISPLAY_DATA', daysFilter: currentDaysFilter });
            if (response) {
                render(response.siteData, response.activeHostname);
            }
        } catch (error) {
            if (error.message.includes("The message port closed")) {
                if (tickingInterval) clearInterval(tickingInterval);
            }
        }
    }

    async function updateWeeklyView() {
        try {
            const response = await chrome.runtime.sendMessage({ type: 'GET_WEEKLY_DATA' });
            if (response && response.weeklyData) {
                renderWeeklyChart(response.weeklyData);
            }
        } catch (error) {
            console.error("Error fetching weekly data:", error);
        }
    }

    
    function render(siteData, activeHostname) {
        const totalSeconds = siteData.reduce((sum, item) => sum + item.time, 0);
        totalTimeDisplay.innerHTML = `<span class="total-label">Total Time:</span><span class="total-value">${formatTime(totalSeconds)}</span>`;
        renderList(siteData, activeHostname);
        renderOrUpdateCharts(siteData);
        updateChartVisibility(siteData);
    }

    function renderList(siteData, activeHostname) {
        const fragment = document.createDocumentFragment();
        if (siteData.length === 0) {
            const emptyItem = document.createElement('li');
            emptyItem.className = 'list-item';
            emptyItem.innerHTML = `<span class="hostname">No data for this period.</span>`;
            fragment.appendChild(emptyItem);
        } else {
            siteData.forEach(({ hostname, time }) => {
                const listItem = document.createElement('li');
                listItem.className = 'list-item';
                if (hostname === activeHostname && currentDaysFilter === 1) {
                    listItem.classList.add('list-item--ticking');
                }
                listItem.innerHTML = `<span class="hostname">${formatHostname(hostname)}</span><span class="time">${formatTime(time)}</span>`;
                fragment.appendChild(listItem);
            });
        }
        tabList.innerHTML = '';
        tabList.appendChild(fragment);
    }

    function renderOrUpdateCharts(siteData) {
        const labels = siteData.map(item => formatHostname(item.hostname));
        const timesInMinutes = siteData.map(item => item.time / 60);
        const chartColors = ['#4A90E2', '#50E3C2', '#F5A623', '#BD10E0', '#9013FE', '#F8E71C', '#D0021B', '#7ED321'];
        if (!pieChartInstance || !barChartInstance) {
            const pieCtx = document.getElementById('pieChart').getContext('2d');
            pieChartInstance = new Chart(pieCtx, { type: 'doughnut', options: { animation: false, responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: '#A0A0B0' } }, tooltip: { callbacks: { label: (ctx) => `${ctx.label}: ${formatChartTime(ctx.parsed)}` } } } } });
            const barCtx = document.getElementById('barChart').getContext('2d');
            barChartInstance = new Chart(barCtx, { type: 'bar', options: { animation: false, indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => formatChartTime(ctx.parsed.x) } } }, scales: { x: { grid: { color: '#2A2A4A' }, ticks: { color: '#A0A0B0', callback: (val) => formatChartTime(val) } }, y: { grid: { display: false }, ticks: { color: '#A0A0B0' } } } } });
        }
        pieChartInstance.data.labels = labels;
        pieChartInstance.data.datasets[0] = { data: timesInMinutes, backgroundColor: chartColors, borderColor: '#1A1A2E', borderWidth: 2 };
        barChartInstance.data.labels = labels.slice(0, 5);
        barChartInstance.data.datasets[0] = { label: 'Time Spent (minutes)', data: timesInMinutes.slice(0, 5), backgroundColor: chartColors.slice(0, 5), borderRadius: 5 };
        pieChartInstance.update();
        barChartInstance.update();
    }
    
    function renderWeeklyChart(weeklyData) {
        const hasData = weeklyData.some(time => time > 0);
        
        weeklyChartContainer.style.display = hasData ? 'flex' : 'none';
        noWeeklyData.style.display = hasData ? 'none' : 'block';

        if (!hasData) return;

        const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
        const timesInMinutes = weeklyData.map(seconds => seconds / 60);
        const chartColors = ['#4A90E2', '#50E3C2', '#F5A623', '#BD10E0', '#9013FE', '#F8E71C', '#D0021B'];

        if (!weeklyBarChartInstance) {
            const weeklyCtx = document.getElementById('weeklyBarChart').getContext('2d');
            weeklyBarChartInstance = new Chart(weeklyCtx, {
                type: 'bar',
                options: {
                    animation: false,
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => formatChartTime(ctx.parsed.y) } } },
                    scales: {
                        y: { beginAtZero: true, grid: { color: '#2A2A4A' }, ticks: { color: '#A0A0B0', callback: (val) => formatChartTime(val) } },
                        x: { grid: { display: false }, ticks: { color: '#A0A0B0' } }
                    }
                }
            });
        }

        weeklyBarChartInstance.data.labels = labels;
        weeklyBarChartInstance.data.datasets[0] = {
            label: 'Time Spent (minutes)',
            data: timesInMinutes,
            backgroundColor: chartColors,
            borderRadius: 5
        };
        weeklyBarChartInstance.update();
    }

    function updateChartVisibility(siteData) {
        const hasData = siteData.length > 0;
        chartsContainer.style.display = hasData ? 'flex' : 'none';
        noChartData.style.display = hasData ? 'none' : 'block';
    }

    
    function formatTime(seconds) {
        if (isNaN(seconds) || seconds < 0) return "00:00:00";
        const h = Math.floor(seconds / 3600).toString().padStart(2, '0');
        const m = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0');
        const s = Math.floor(seconds % 60).toString().padStart(2, '0');
        return `${h}:${m}:${s}`;
    }

    
    function formatChartTime(totalMinutes) {
        totalMinutes = Math.round(totalMinutes);
        if (isNaN(totalMinutes) || totalMinutes <= 0) return "0m";

        const hours = Math.floor(totalMinutes / 60);
        const minutes = totalMinutes % 60;

        if (hours === 0) {
            return `${minutes}m`;
        }
        if (minutes === 0) {
            return `${hours}h`;
        }
        return `${hours}h ${minutes}m`;
    }

    function formatHostname(hostname) {
        if (settings.showSimpleNames) {
            const parts = hostname.replace(/^(www\.)/, '').split('.');
            if (parts.length > 1) {
                return parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
            }
        }
        return hostname;
    }

    
    function addEventListeners() {
        settingsBtn.addEventListener('click', () => {
            chrome.runtime.openOptionsPage();
        });
        timeFrameSelector.addEventListener('click', (e) => {
            if (e.target.classList.contains('time-frame-btn') && !e.target.classList.contains('active')) {
                timeFrameSelector.querySelector('.active').classList.remove('active');
                e.target.classList.add('active');
                currentDaysFilter = parseInt(e.target.dataset.days, 10);
                masterUpdate();
            }
        });
        
        document.getElementById('listViewBtn').addEventListener('click', () => {
            document.getElementById('chartView').classList.remove('active');
            document.getElementById('weeklyView').classList.remove('active');
            document.getElementById('listView').classList.add('active');
            document.getElementById('chartViewBtn').classList.remove('active');
            document.getElementById('weeklyViewBtn').classList.remove('active');
            document.getElementById('listViewBtn').classList.add('active');
        });
        document.getElementById('chartViewBtn').addEventListener('click', () => {
            document.getElementById('listView').classList.remove('active');
            document.getElementById('weeklyView').classList.remove('active');
            document.getElementById('chartView').classList.add('active');
            document.getElementById('listViewBtn').classList.remove('active');
            document.getElementById('weeklyViewBtn').classList.remove('active');
            document.getElementById('chartViewBtn').classList.add('active');
        });
        document.getElementById('weeklyViewBtn').addEventListener('click', () => {
            document.getElementById('listView').classList.remove('active');
            document.getElementById('chartView').classList.remove('active');
            document.getElementById('weeklyView').classList.add('active');
            document.getElementById('listViewBtn').classList.remove('active');
            document.getElementById('chartViewBtn').classList.remove('active');
            document.getElementById('weeklyViewBtn').classList.add('active');
            updateWeeklyView();
        });
    }

    initialize();
});