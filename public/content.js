(() => {
    const selectors = {
        game: '#ui-game',
        log: '.virtualScroller-lSkdkGJi',
        message: '.feedMessage-O8TLknGe .messagePart-XeUsOgLX',
        player: 'span[style*="font-weight"]',
        resource: 'img[alt]',
    };
    const resourceTypes = ['Lumber', 'Wool', 'Grain', 'Ore', 'Brick'];
    const cards = ['Development Card']
    const processedIndices = new Set();
    let virtualScroller = null;
    let gameUrl = '';
    let playerResources = Object.create(null);
    let hasSeenStart = false;
    let storageKey;
    let pendingWrite = Promise.resolve();

    const PLAYER_COLORS = {
        1: '#e53935', // Red
        2: '#1976d2', // Blue
        3: '#ef6c00', // Orange
        4: '#388e3c', // Green
    };

    let lastSavedRoster = '';

    function readPlayerRoster() {
        const rows = document.querySelectorAll(
            '[data-player-information-container="true"] [data-player-color]',
        );

        const roster = [];

        for (const row of rows) {
            const name = row
                .querySelector('[class*="username-"], [class*="usernameLarge-"]')
                ?.textContent?.trim();

            if (name) {
                roster.push({
                    name,
                    color: PLAYER_COLORS[row.dataset.playerColor] ?? null,
                });
            }
        }

        return roster;
    }

    function reportError(error) {
        console.error('[Colonist Tracker]', error);
    }

    function getMyUsername() {
        return document.querySelector(
            '[data-player-information-container="true"] ' +
            '[class*="playerInformation-"][class*="currentUser-"] ' +
            '[class*="usernameLarge-"]',
        )?.textContent?.trim();
    }

    function saveResourceUpdate(playerRoster) {
        pendingWrite = chrome.storage.local.set({
            [storageKey]: {
                gameUrl,
                playerResources,
                processedIndices: [...processedIndices],
                playerRoster,
            },
        }).catch(reportError);
    }

    function countResources(message) {
        const clone = message.cloneNode(true);


        let players = [];

        // Add spaces around tokens so adjacent elements don't become "Bobgot".
        for (const name of clone.querySelectorAll(selectors.player)) {
            const player = name.textContent.trim();
            if (!player) continue;

            const index = players.push(player) - 1;
            name.replaceWith(document.createTextNode(` @player${index} `));
        }

        for (const image of clone.querySelectorAll('img[alt]')) {
            const alt = image.alt.trim();
            const resource = resourceTypes.find(
                type => type.toLowerCase() === alt.toLowerCase(),
            );
            image.replaceWith(
                document.createTextNode(resource ? ` [${resource}] ` : ` ${alt} `),
            );
        }

        let text = clone.textContent.replace(/\s+/g, ' ').trim();

        if (/\bYou\b/i.test(text)) {
            const myUsername = getMyUsername();
            if (!myUsername) return false; // Leave this row available for a retry.
          
            const orderedPlayers = [];
          
            text = text.replace(/@player(\d+)\b|\bYou\b/gi, (_, index) => {
              const name = index === undefined ? myUsername : players[Number(index)];
              orderedPlayers.push(name);
              return `@player${orderedPlayers.length - 1}`;
            });
          
            players = orderedPlayers;
          }
          
        const [player, otherPlayer] = players;
        if (!player) return;

        function adjust(name, resources, delta) {
            if (resources.length === 0) return;

            const counts = playerResources[name] ??= Object.fromEntries(
                resourceTypes.map(type => [type, 0]),
            );
            for (const resource of resources) {
                const count = counts[resource] ?? 0;

                if (delta === -1 && resource !== 'Mystery' && count === 0 && (counts.Mystery ?? 0) > 0
                ) {
                    counts.Mystery--;
                }
                else {
                    counts[resource] = count + delta;
                }
            }
        }

        function readResources(fragment) {
            return [...fragment.matchAll(/\[(Lumber|Wool|Grain|Ore|Brick)\]/g)]
                .map(match => match[1]);
        }

        const discard = text.match(/^@player0 discarded (.+)$/i);
        if (discard) {
            adjust(player, readResources(discard[1]), -1);
            return;
        }

        const bankWithdrawal = text.match(/^@player0 took from (?:the )?bank (.+)$/i);
        if (bankWithdrawal) {
            adjust(player, readResources(bankWithdrawal[1]), 1);
            return;
        }

        const trade = text.match(
            /^@player0 gave (.+?) and got (.+?) from @player1\b/i,
        );
        if (trade && otherPlayer && player !== otherPlayer) {
            const given = readResources(trade[1]);
            const received = readResources(trade[2]);
            if (!given.length || !received.length) return;

            adjust(player, given, -1);
            adjust(player, received, 1);
            adjust(otherPlayer, given, 1);
            adjust(otherPlayer, received, -1);
            return;
        }

        if (/^@player0 built a road\b/i.test(text)) {
            adjust(player, ['Lumber', 'Brick'], -1);
        } else if (/^@player0 built a settlement\b/i.test(text)) {
            adjust(player, ['Lumber', 'Brick', 'Wool', 'Grain'], -1);
        } else if (/^@player0 built a city\b/i.test(text)) {
            adjust(player, ['Ore', 'Ore', 'Ore', 'Grain', 'Grain'], -1);
        } else if (/^@player0 bought \b/i.test(text)) {
            adjust(player, ['Wool', 'Grain', 'Ore'], -1);
        } else if (/^@player0 (?:got|received starting resources)\b/i.test(text)) {
            adjust(player, readResources(text), 1);
        }

        const bankTrade = text.match(/^@player0 gave (?:the )?bank (.+?) and took (.+)$/i);
        if (bankTrade) {
            const given = readResources(bankTrade[1]);
            const taken = readResources(bankTrade[2]);
            if (!given.length || !taken.length) return;

            adjust(player, given, -1);
            adjust(player, taken, 1);
            return;
        }

        const monopoly = text.match(
            /^@player0 stole (\d+) \[(Lumber|Wool|Grain|Ore|Brick)\][.!]?$/,
        );

        if (monopoly) {
            const [, amount, resource] = monopoly;
            adjust(player, [resource], Number(amount));

            for (const [name, counts] of Object.entries(playerResources)) {
                if (name !== player) counts[resource] = 0;
            }

            return;
        }
        console.log({ isYourSteal, players, text });
        const normalizedText = text.replace(/^You(?=\s+stole\b)/i, '@player0');
        const steal = normalizedText.match(/^@player0 stole (.+?) from @player1\b/i);
        //const steal = text.match(/^@player0 stole (.+?) from @player1\b/i);
        if (steal && otherPlayer && player !== otherPlayer) {
            const [resource, ...extra] = readResources(steal[1]);
            if (extra.length) return;

            if (resource) {
                adjust(otherPlayer, [resource], -1);
                adjust(player, [resource], 1);
            } else if (/^(?:(?:a|one|1) )?(?:(?:unknown|mystery) )?(?:resource )?card$/i.test(steal[1])) {
                const victim = playerResources[otherPlayer];
                if (!victim) return;

                const total = resourceTypes.reduce(
                    (sum, type) => sum + (victim[type] ?? 0),
                    victim.Mystery ?? 0,
                );
                if (total < 1) return;

                for (const type of resourceTypes) {
                    victim[type] = Math.max(0, (victim[type] ?? 0) - 1);
                }
                const guaranteed = resourceTypes.reduce((sum, type) => sum + victim[type], 0);
                victim.Mystery = total - 1 - guaranteed;
                adjust(player, ['Mystery'], 1);
            }
            return;
        }
    }

    function scanVisibleItems() {
        const rows = Array.from(virtualScroller.querySelectorAll('[data-index]'), (element) => ({
            element,
            index: Number.parseInt(element.getAttribute('data-index') ?? '', 10),
        })).filter(({ index }) => Number.isInteger(index) && index >= 0)
            .sort((a, b) => a.index - b.index);

        // console.log('[tracker] scan', {
        //     rows: rows.length,
        //     hasSeenStart,
        //     zeroAlreadyProcessed: processedIndices.has(0),
        //   });

        let readNewIndex = false;
        for (const { element, index } of rows) {
            if ((!hasSeenStart && index !== 0) || processedIndices.has(index)) continue;
            const message = element.querySelector(selectors.message);
            if (!message) continue;
            console.log(message);
            countResources(message);
            processedIndices.add(index);
            if (index === 0) hasSeenStart = true;
            readNewIndex = true;
        }

        const playerRoster = readPlayerRoster();
        const rosterSignature = JSON.stringify(playerRoster);

        if (readNewIndex || rosterSignature !== lastSavedRoster) {
            lastSavedRoster = rosterSignature;
            saveResourceUpdate(playerRoster);
        }
    }

    let scanQueued = false;
    let busy = false;
    let needsScan = false;

    function scheduleScan() {
        if (busy) {
            needsScan = true;
            return;
        }
        if (scanQueued) return;
        scanQueued = true;
        queueMicrotask(async () => {
            scanQueued = false;
            busy = true;
            try {
                const scroller = document.querySelector(selectors.game)
                    ?.querySelector(selectors.log);
                virtualScroller = scroller ?? null;
                if (!virtualScroller) return;
                const url = location.href;
                if (url !== gameUrl) {
                    const result = await chrome.storage.local.get(storageKey);
                    if (location.href !== url || !virtualScroller.isConnected) {
                        needsScan = true;
                        return;
                    }
                    const saved = result[storageKey];
                    gameUrl = url;
                    playerResources = Object.assign(Object.create(null), saved?.gameUrl === url ? saved.playerResources : {});
                    processedIndices.clear();
                    if (saved?.gameUrl === url) {
                        for (const index of saved.processedIndices) processedIndices.add(index);
                    }
                    hasSeenStart = processedIndices.has(0);
                }
                scanVisibleItems();
            } catch (error) {
                reportError(error);
            } finally {
                busy = false;
                if (needsScan) {
                    needsScan = false;
                    scheduleScan();
                }
            }
        });
    }

    async function start() {
        const response = await chrome.runtime.sendMessage({ type: 'COLONIST_TRACKER_TAB' });
        if (!Number.isInteger(response?.tabId)) throw new Error('Could not identify game tab');
        storageKey = `colonistTracker:${response.tabId}`;
        chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
            if (message?.type !== 'RESET_TRACKER') return;
            if (busy) {
                sendResponse({ cleared: false });
                return;
            }
            busy = true;
            gameUrl = location.href;
            playerResources = Object.create(null);
            processedIndices.clear();
            hasSeenStart = false;
            pendingWrite.then(() => chrome.storage.local.remove(storageKey)).then(() => {
                sendResponse({ cleared: true });
            }).catch((error) => {
                gameUrl = '';
                reportError(error);
                sendResponse({ cleared: false });
            }).finally(() => {
                busy = false;
                if (needsScan) {
                    needsScan = false;
                    scheduleScan();
                }
            });
            return true;
        });
        new MutationObserver(scheduleScan).observe(document.documentElement, {
            childList: true,
            subtree: true,
            characterData: true,
            attributes: true,
            attributeFilter: ['data-index', 'alt', 'class'],
        });
        document.addEventListener('scroll', scheduleScan, { capture: true, passive: true });
        window.addEventListener('popstate', scheduleScan);
        window.addEventListener('hashchange', scheduleScan);
        scheduleScan();
    }
    start().catch(reportError);
})();
