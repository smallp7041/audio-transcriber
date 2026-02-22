document.addEventListener('DOMContentLoaded', () => {
    const dropZone = document.getElementById('drop-zone');
    const fileInput = document.getElementById('file-input');
    const browseBtn = document.getElementById('browse-btn');
    const fileReadyState = document.getElementById('file-ready-state');
    const filePreviewName = document.getElementById('file-preview-name');
    const filePreviewSize = document.getElementById('file-preview-size');
    const fileRemoveBtn = document.getElementById('file-remove-btn');
    const startTranscribeBtn = document.getElementById('start-transcribe-btn');
    const loadingState = document.getElementById('loading-state');
    const resultArea = document.getElementById('result-area');
    const audioPlayerWrap = document.getElementById('audio-player-wrap');
    const segmentsContainer = document.getElementById('segments-container');
    const plainTextContainer = document.getElementById('plain-text-container');
    const transcriptionText = document.getElementById('transcription-text');
    const errorMessage = document.getElementById('error-message');
    const errorText = document.getElementById('error-text');
    const resetBtn = document.getElementById('reset-btn');
    const copyBtn = document.getElementById('copy-btn');
    const downloadBtn = document.getElementById('download-btn');
    const srtBtn = document.getElementById('srt-btn');
    const vttBtn = document.getElementById('vtt-btn');
    const pdfBtn = document.getElementById('pdf-btn');
    const docBtn = document.getElementById('doc-btn');
    const errorCloseBtn = document.getElementById('error-close-btn');
    const timerDisplay = document.getElementById('timer-display');
    const audioPlayer = document.getElementById('audio-player');
    const historyBtn = document.getElementById('history-btn');
    const historyPanel = document.getElementById('history-panel');
    const historyCloseBtn = document.getElementById('history-close-btn');
    const historyList = document.getElementById('history-list');
    const singleFilePreview = document.getElementById('single-file-preview');
    const batchFileList = document.getElementById('batch-file-list');
    const batchCount = document.getElementById('batch-count');
    const batchItems = document.getElementById('batch-items');
    const batchClearBtn = document.getElementById('batch-clear-btn');
    const batchProgress = document.getElementById('batch-progress');
    const batchProgressFill = document.getElementById('batch-progress-fill');
    const batchProgressText = document.getElementById('batch-progress-text');
    const loadingText = document.getElementById('loading-text');
    const batchTabs = document.getElementById('batch-tabs');
    const llmBtn = document.getElementById('llm-btn');
    const llmMenu = document.getElementById('llm-menu');
    const apiKeyInput = document.getElementById('api-key-input');
    const summaryModal = document.getElementById('summary-modal');
    const summaryCloseBtn = document.getElementById('summary-close-btn');
    const summaryBody = document.getElementById('summary-body');
    const undoToast = document.getElementById('undo-toast');
    const undoBtn = document.getElementById('undo-btn');
    const engineSelect = document.getElementById('engine-select');
    const engineHint = document.getElementById('engine-hint');

    const MAX_FILE_SIZE = 500 * 1024 * 1024; // 500MB
    let timerInterval = null;
    let currentSegments = [];
    let currentFullText = '';
    let audioBlobUrl = null;
    let selectedFile = null;
    let selectedFiles = []; // 批次檔案
    let batchResults = []; // 批次結果
    let activeBatchIndex = 0; // 當前顯示的批次結果
    let outputMode = 'plain'; // 'plain' or 'timeline'
    let undoBackup = null; // LLM 復原備份
    let undoTimeout = null;

    // 檔案選擇事件
    browseBtn.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 1) {
            selectFiles(Array.from(e.target.files));
        } else if (e.target.files.length === 1) {
            selectFile(e.target.files[0]);
        }
    });

    // 拖放事件
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
    });

    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('dragover');
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
        if (e.dataTransfer.files.length > 1) {
            selectFiles(Array.from(e.dataTransfer.files));
        } else if (e.dataTransfer.files.length === 1) {
            selectFile(e.dataTransfer.files[0]);
        }
    });

    // 移除檔案按鈕
    fileRemoveBtn.addEventListener('click', () => {
        showUploadArea();
    });

    // 開始轉錄按鈕
    startTranscribeBtn.addEventListener('click', () => {
        outputMode = document.querySelector('input[name="output-mode"]:checked').value;
        if (selectedFiles.length > 1) {
            startBatchTranscription();
        } else if (selectedFile) {
            startTranscription(selectedFile);
        }
    });

    // 批次清除按鈕
    batchClearBtn.addEventListener('click', () => {
        showUploadArea();
    });

    // 重置按鈕
    resetBtn.addEventListener('click', () => {
        showUploadArea();
    });

    // 純文字 textarea 編輯同步
    transcriptionText.addEventListener('input', () => {
        currentFullText = transcriptionText.value;
    });

    // 複製功能 (純文字)
    copyBtn.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(currentFullText);
        } catch {
            const textarea = document.createElement('textarea');
            textarea.value = currentFullText;
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand('copy');
            document.body.removeChild(textarea);
        }

        const originalText = copyBtn.innerHTML;
        copyBtn.innerHTML = '<i class="fa-solid fa-check"></i> 已複製';
        setTimeout(() => {
            copyBtn.innerHTML = originalText;
        }, 2000);
    });

    // 下載 TXT
    downloadBtn.addEventListener('click', () => {
        downloadFile(currentFullText, 'transcription.txt', 'text/plain');
    });

    // 下載 SRT
    srtBtn.addEventListener('click', () => {
        const srtContent = generateSRT(currentSegments);
        downloadFile(srtContent, 'transcription.srt', 'text/plain');
    });

    // 下載 VTT
    vttBtn.addEventListener('click', () => {
        const vttContent = generateVTT(currentSegments);
        downloadFile(vttContent, 'transcription.vtt', 'text/vtt');
    });

    // 下載 PDF
    pdfBtn.addEventListener('click', () => {
        const container = document.createElement('div');
        container.style.fontFamily = "'Noto Sans TC', sans-serif";
        container.style.fontSize = '14px';
        container.style.lineHeight = '2';
        container.style.color = '#222';
        container.style.padding = '20px';

        if (outputMode === 'timeline' && currentSegments.length > 0) {
            currentSegments.forEach(seg => {
                const p = document.createElement('p');
                p.style.marginBottom = '8px';
                const timeSpan = document.createElement('span');
                timeSpan.style.color = '#0088cc';
                timeSpan.style.fontWeight = 'bold';
                timeSpan.style.marginRight = '10px';
                timeSpan.textContent = `[${formatTime(seg.start)}]`;
                p.appendChild(timeSpan);
                p.appendChild(document.createTextNode(seg.text));
                container.appendChild(p);
            });
        } else {
            const p = document.createElement('p');
            p.style.whiteSpace = 'pre-wrap';
            p.textContent = currentFullText;
            container.appendChild(p);
        }

        html2pdf().set({
            margin: [15, 15, 15, 15],
            filename: 'transcription.pdf',
            html2canvas: { scale: 2, useCORS: true },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        }).from(container).save();
    });

    // 下載 DOC
    docBtn.addEventListener('click', () => {
        let bodyHtml = '';
        if (outputMode === 'timeline' && currentSegments.length > 0) {
            currentSegments.forEach(seg => {
                bodyHtml += `<p><span style="color:#0088cc;font-weight:bold;">[${formatTime(seg.start)}]</span> ${escapeHtml(seg.text)}</p>`;
            });
        } else {
            bodyHtml = `<p style="white-space:pre-wrap;">${escapeHtml(currentFullText)}</p>`;
        }

        const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><style>body{font-family:'Noto Sans TC',sans-serif;font-size:14px;line-height:2;color:#222;}</style></head>
<body>${bodyHtml}</body></html>`;

        const blob = new Blob(['\ufeff' + html], { type: 'application/msword' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'transcription.doc';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    });

    // 錯誤關閉按鈕
    errorCloseBtn.addEventListener('click', () => {
        showUploadArea();
    });

    // 歷史紀錄按鈕
    historyBtn.addEventListener('click', () => {
        historyPanel.classList.toggle('hidden');
        if (!historyPanel.classList.contains('hidden')) {
            renderHistory();
        }
    });

    historyCloseBtn.addEventListener('click', () => {
        historyPanel.classList.add('hidden');
    });

    // API Key 存取 sessionStorage
    const savedApiKey = sessionStorage.getItem('anthropic_api_key');
    if (savedApiKey) apiKeyInput.value = savedApiKey;
    updateLLMVisibility();

    apiKeyInput.addEventListener('input', () => {
        sessionStorage.setItem('anthropic_api_key', apiKeyInput.value);
        updateLLMVisibility();
    });

    // 根據 API Key 有無顯示/隱藏 AI 潤飾按鈕
    function updateLLMVisibility() {
        const hasKey = apiKeyInput.value.trim().length > 0;
        llmBtn.closest('.llm-dropdown').classList.toggle('hidden', !hasKey);
    }

    // === 引擎切換邏輯 ===

    const WHISPER_MODELS = [
        { value: 'base', label: 'Base (快速預覽)' },
        { value: 'small', label: 'Small (平衡推薦)' },
        { value: 'medium', label: 'Medium (高精確度)' },
        { value: 'large-v3', label: 'Large-v3 (極致精度)' },
    ];

    const QWEN_MODELS = [
        { value: 'qwen-0.6b', label: '0.6B (輕量快速，約需 2GB 顯存)' },
        { value: 'qwen-1.7b', label: '1.7B (高精度，約需 6GB 顯存)' },
    ];

    const ENGINE_HINTS = {
        whisper: 'Faster-Whisper：輕量快速，適合一般場景，支援 CPU 運行',
        qwen: 'Qwen3-ASR：阿里雲通義最新語音模型，中文辨識精度極高，支援 52 種語言，需要 GPU 加速',
    };

    engineSelect.addEventListener('change', () => {
        updateModelOptions();
    });

    function updateModelOptions() {
        const engine = engineSelect.value;
        const modelSelect = document.getElementById('model-select');
        const models = engine === 'qwen' ? QWEN_MODELS : WHISPER_MODELS;

        modelSelect.innerHTML = '';
        models.forEach((m, i) => {
            const opt = document.createElement('option');
            opt.value = m.value;
            opt.textContent = m.label;
            if (i === 0) opt.selected = true;
            modelSelect.appendChild(opt);
        });

        engineHint.textContent = ENGINE_HINTS[engine] || '';
    }

    // LLM 下拉選單
    llmBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        llmMenu.classList.toggle('hidden');
    });

    document.addEventListener('click', () => {
        llmMenu.classList.add('hidden');
    });

    llmMenu.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        e.stopPropagation();
        llmMenu.classList.add('hidden');
        processWithLLM(btn.dataset.action);
    });

    // 摘要 modal 關閉
    summaryCloseBtn.addEventListener('click', () => {
        summaryModal.classList.add('hidden');
    });

    summaryModal.addEventListener('click', (e) => {
        if (e.target === summaryModal) summaryModal.classList.add('hidden');
    });

    // 復原按鈕
    undoBtn.addEventListener('click', () => {
        if (undoBackup) {
            currentFullText = undoBackup.text;
            currentSegments = undoBackup.segments;
            undoBackup = null;
            hideUndoToast();

            // 重新渲染
            if (outputMode === 'timeline') {
                renderSegments();
            } else {
                transcriptionText.value = currentFullText;
            }
        }
    });

    // 音訊播放時自動高亮對應段落
    audioPlayer.addEventListener('timeupdate', () => {
        const currentTime = audioPlayer.currentTime;
        const segmentEls = segmentsContainer.querySelectorAll('.segment-item');

        segmentEls.forEach((el, index) => {
            const seg = currentSegments[index];
            if (seg && currentTime >= seg.start && currentTime < seg.end) {
                if (!el.classList.contains('active')) {
                    segmentEls.forEach(s => s.classList.remove('active'));
                    el.classList.add('active');
                    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            }
        });
    });

    // 選擇檔案（顯示預覽，不立即上傳）
    function selectFile(file) {
        // 驗證檔案類型
        if (!file.type.startsWith('audio/') && !file.name.match(/\.(mp3|wav|m4a|ogg|flac|wma|aac|webm)$/i)) {
            showError("請上傳有效的音訊檔案 (MP3, WAV, M4A 等)");
            return;
        }

        // 驗證檔案大小
        if (file.size > MAX_FILE_SIZE) {
            const sizeMB = (file.size / 1024 / 1024).toFixed(1);
            showError(`檔案過大 (${sizeMB}MB)，上限為 500MB`);
            return;
        }

        selectedFile = file;

        // 建立音訊 blob URL
        if (audioBlobUrl) {
            URL.revokeObjectURL(audioBlobUrl);
        }
        audioBlobUrl = URL.createObjectURL(file);

        // 顯示檔案預覽
        filePreviewName.textContent = file.name;
        filePreviewSize.textContent = formatFileSize(file.size);
        showFileReady();
    }

    // 選擇多個檔案（批次模式）
    function selectFiles(files) {
        const validFiles = files.filter(file => {
            if (!file.type.startsWith('audio/') && !file.name.match(/\.(mp3|wav|m4a|ogg|flac|wma|aac|webm)$/i)) {
                return false;
            }
            if (file.size > MAX_FILE_SIZE) {
                return false;
            }
            return true;
        });

        if (validFiles.length === 0) {
            showError("沒有有效的音訊檔案");
            return;
        }

        if (validFiles.length === 1) {
            selectFile(validFiles[0]);
            return;
        }

        selectedFiles = validFiles;
        selectedFile = validFiles[0];

        // 顯示批次檔案列表
        singleFilePreview.classList.add('hidden');
        batchFileList.classList.remove('hidden');
        batchCount.textContent = `已選取 ${validFiles.length} 個檔案`;

        batchItems.innerHTML = '';
        validFiles.forEach((file, idx) => {
            const item = document.createElement('div');
            item.className = 'batch-item';
            item.innerHTML = `
                <i class="fa-solid fa-file-audio batch-item-icon"></i>
                <span class="batch-item-name">${escapeHtml(file.name)}</span>
                <span class="batch-item-size">${formatFileSize(file.size)}</span>
                <span class="batch-item-status pending" data-batch-idx="${idx}"><i class="fa-solid fa-clock"></i></span>
            `;
            batchItems.appendChild(item);
        });

        showFileReady();
    }

    // 批次轉錄
    async function startBatchTranscription() {
        showLoading();
        batchProgress.classList.remove('hidden');
        batchResults = [];

        const engine = engineSelect.value;
        const modelSize = document.getElementById('model-select').value;
        const language = document.getElementById('language-select').value;
        const prompt = document.getElementById('prompt-input').value.trim();
        const total = selectedFiles.length;

        for (let i = 0; i < total; i++) {
            const file = selectedFiles[i];
            batchProgressFill.style.width = `${((i) / total) * 100}%`;
            batchProgressText.textContent = `正在處理 ${i + 1} / ${total} 個檔案`;
            loadingText.innerHTML = `正在轉錄: ${escapeHtml(file.name)}<br><span class="sub-text">第 ${i + 1} 個，共 ${total} 個（${engine === 'qwen' ? 'Qwen3-ASR' : 'Whisper'}）</span>`;

            // 更新批次列表中的狀態
            const statusEl = batchItems.querySelector(`[data-batch-idx="${i}"]`);
            if (statusEl) {
                statusEl.className = 'batch-item-status processing';
                statusEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
            }

            const formData = new FormData();
            formData.append('file', file);
            formData.append('engine', engine);
            formData.append('model_size', modelSize);
            if (language) formData.append('language', language);
            if (prompt) formData.append('prompt', prompt);

            try {
                const response = await fetch('/upload', {
                    method: 'POST',
                    body: formData
                });

                if (!response.ok) {
                    const errorData = await response.json();
                    throw new Error(errorData.detail || '伺服器錯誤');
                }

                const data = await response.json();
                batchResults.push({
                    filename: file.name,
                    text: data.text || '',
                    segments: data.segments || [],
                    language: data.language,
                    blobUrl: URL.createObjectURL(file),
                    error: null,
                });

                // 自動存入歷史紀錄
                addToHistory(file.name, data.text || '', data.segments || [], data.language, outputMode);

                if (statusEl) {
                    statusEl.className = 'batch-item-status done';
                    statusEl.innerHTML = '<i class="fa-solid fa-check"></i>';
                }
            } catch (error) {
                batchResults.push({
                    filename: file.name,
                    text: '',
                    segments: [],
                    language: null,
                    blobUrl: null,
                    error: error.message,
                });

                if (statusEl) {
                    statusEl.className = 'batch-item-status error';
                    statusEl.innerHTML = '<i class="fa-solid fa-xmark"></i>';
                }
            }
        }

        stopTimer();
        batchProgressFill.style.width = '100%';
        batchProgressText.textContent = `完成 ${total} / ${total}`;

        // 顯示批次結果
        showBatchResult();
    }

    // 顯示批次結果
    function showBatchResult() {
        stopTimer();
        hideAll();
        resultArea.classList.remove('hidden');

        // 建立 tabs
        batchTabs.classList.remove('hidden');
        batchTabs.innerHTML = '';
        batchResults.forEach((result, idx) => {
            const tab = document.createElement('button');
            tab.className = 'batch-tab' + (idx === 0 ? ' active' : '');
            tab.textContent = result.filename;
            tab.title = result.error ? `錯誤: ${result.error}` : result.filename;
            if (result.error) {
                tab.style.borderColor = 'var(--error-color)';
                tab.style.color = 'var(--error-color)';
            }
            tab.addEventListener('click', () => switchBatchTab(idx));
            batchTabs.appendChild(tab);
        });

        // 顯示第一個結果
        switchBatchTab(0);
    }

    function switchBatchTab(index) {
        activeBatchIndex = index;
        const result = batchResults[index];
        if (!result) return;

        // 更新 tab active 狀態
        batchTabs.querySelectorAll('.batch-tab').forEach((tab, i) => {
            tab.classList.toggle('active', i === index);
        });

        currentSegments = result.segments;
        currentFullText = result.text;

        if (result.error) {
            // 顯示錯誤訊息在結果區
            audioPlayerWrap.classList.add('hidden');
            segmentsContainer.classList.add('hidden');
            plainTextContainer.classList.remove('hidden');
            srtBtn.classList.add('hidden');
            vttBtn.classList.add('hidden');
            transcriptionText.value = `轉錄失敗: ${result.error}`;
            return;
        }

        pdfBtn.classList.remove('hidden');
        docBtn.classList.remove('hidden');

        if (outputMode === 'timeline') {
            if (result.blobUrl) {
                audioPlayerWrap.classList.remove('hidden');
                audioPlayer.src = result.blobUrl;
            } else {
                audioPlayerWrap.classList.add('hidden');
            }
            segmentsContainer.classList.remove('hidden');
            plainTextContainer.classList.add('hidden');
            srtBtn.classList.remove('hidden');
            vttBtn.classList.remove('hidden');
            renderSegments();
        } else {
            audioPlayerWrap.classList.add('hidden');
            segmentsContainer.classList.add('hidden');
            plainTextContainer.classList.remove('hidden');
            srtBtn.classList.add('hidden');
            vttBtn.classList.add('hidden');
            renderPlainText();
        }
    }

    // 開始轉錄
    async function startTranscription(file) {
        showLoading();

        const engine = engineSelect.value;
        const modelSize = document.getElementById('model-select').value;
        const language = document.getElementById('language-select').value;
        const prompt = document.getElementById('prompt-input').value.trim();
        const formData = new FormData();
        formData.append('file', file);
        formData.append('engine', engine);
        formData.append('model_size', modelSize);
        if (language) {
            formData.append('language', language);
        }
        if (prompt) {
            formData.append('prompt', prompt);
        }

        try {
            const response = await fetch('/upload', {
                method: 'POST',
                body: formData
            });

            stopTimer();

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.detail || errorData.error || '伺服器錯誤');
            }

            const data = await response.json();
            currentSegments = data.segments || [];
            currentFullText = data.text || '';

            // 自動存入歷史紀錄
            addToHistory(file.name, currentFullText, currentSegments, data.language, outputMode);

            showResult();

        } catch (error) {
            stopTimer();
            showError(`轉錄失敗: ${error.message}`);
        }
    }

    // 渲染時間軸分段
    function renderSegments() {
        segmentsContainer.innerHTML = '';

        if (currentSegments.length === 0) {
            segmentsContainer.innerHTML = '<p class="no-segments">無分段資料</p>';
            return;
        }

        currentSegments.forEach((seg, index) => {
            const item = document.createElement('div');
            item.className = 'segment-item';
            item.dataset.index = index;

            const timestamp = document.createElement('span');
            timestamp.className = 'segment-timestamp';
            timestamp.textContent = formatTime(seg.start);
            timestamp.title = `跳轉到 ${formatTime(seg.start)}`;
            timestamp.addEventListener('click', () => {
                audioPlayer.currentTime = seg.start;
                audioPlayer.play();
            });

            const text = document.createElement('span');
            text.className = 'segment-text';
            text.textContent = seg.text;
            text.contentEditable = 'true';
            text.spellcheck = false;

            // 攔截 Enter 鍵，防止插入 <br>
            text.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                }
            });

            // blur 時同步回 currentSegments 並重建 currentFullText
            text.addEventListener('blur', () => {
                const newText = text.textContent.trim();
                currentSegments[index].text = newText;
                currentFullText = currentSegments.map(s => s.text).join('');
            });

            // 段落操作按鈕
            const actions = document.createElement('div');
            actions.className = 'segment-actions';

            // 合併按鈕（最後一段不顯示）
            if (index < currentSegments.length - 1) {
                const mergeBtn = document.createElement('button');
                mergeBtn.className = 'segment-action-btn merge-btn';
                mergeBtn.title = '與下一段合併';
                mergeBtn.innerHTML = '<i class="fa-solid fa-arrows-up-to-line fa-rotate-180"></i>';
                mergeBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    mergeSegment(index);
                });
                actions.appendChild(mergeBtn);
            }

            // 拆分按鈕
            const splitBtn = document.createElement('button');
            splitBtn.className = 'segment-action-btn split-btn';
            splitBtn.title = '拆分此段';
            splitBtn.innerHTML = '<i class="fa-solid fa-scissors"></i>';
            splitBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                splitSegment(index, text);
            });
            actions.appendChild(splitBtn);

            item.appendChild(timestamp);
            item.appendChild(text);
            item.appendChild(actions);
            segmentsContainer.appendChild(item);
        });
    }

    // 合併段落
    function mergeSegment(index) {
        if (index >= currentSegments.length - 1) return;
        const current = currentSegments[index];
        const next = currentSegments[index + 1];
        current.text = current.text + next.text;
        current.end = next.end;
        currentSegments.splice(index + 1, 1);
        currentFullText = currentSegments.map(s => s.text).join('');
        renderSegments();
    }

    // 拆分段落
    function splitSegment(index, textEl) {
        const seg = currentSegments[index];
        const fullText = seg.text;

        // 取得游標位置
        const selection = window.getSelection();
        let splitPos = Math.floor(fullText.length / 2); // 預設中間

        if (selection.rangeCount > 0 && textEl.contains(selection.anchorNode)) {
            const range = selection.getRangeAt(0);
            const preRange = document.createRange();
            preRange.selectNodeContents(textEl);
            preRange.setEnd(range.startContainer, range.startOffset);
            splitPos = preRange.toString().length;
        }

        if (splitPos <= 0 || splitPos >= fullText.length) {
            splitPos = Math.floor(fullText.length / 2);
        }

        const text1 = fullText.slice(0, splitPos);
        const text2 = fullText.slice(splitPos);

        // 按文字比例估算時間切分點
        const ratio = splitPos / fullText.length;
        const splitTime = seg.start + (seg.end - seg.start) * ratio;

        const seg1 = { start: seg.start, end: round2(splitTime), text: text1 };
        const seg2 = { start: round2(splitTime), end: seg.end, text: text2 };

        currentSegments.splice(index, 1, seg1, seg2);
        currentFullText = currentSegments.map(s => s.text).join('');
        renderSegments();
    }

    function round2(n) {
        return Math.round(n * 100) / 100;
    }

    // 渲染純文字（適當分段）
    function renderPlainText() {
        if (currentSegments.length === 0) {
            transcriptionText.value = currentFullText;
            return;
        }

        // 依據停頓時間分段：如果兩段之間間隔超過 1.5 秒，插入換行
        const PAUSE_THRESHOLD = 1.5;
        let paragraphs = [];
        let currentParagraph = [];

        currentSegments.forEach((seg, index) => {
            currentParagraph.push(seg.text);

            const nextSeg = currentSegments[index + 1];
            if (nextSeg) {
                const gap = nextSeg.start - seg.end;
                if (gap >= PAUSE_THRESHOLD) {
                    paragraphs.push(currentParagraph.join(''));
                    currentParagraph = [];
                }
            }
        });

        // 最後一段
        if (currentParagraph.length > 0) {
            paragraphs.push(currentParagraph.join(''));
        }

        transcriptionText.value = paragraphs.join('\n\n');
        // 更新 currentFullText 為分段後的文字（供複製使用）
        currentFullText = transcriptionText.value;
    }

    // 檔案大小格式化
    function formatFileSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    }

    // 時間格式化 (秒 -> MM:SS)
    function formatTime(seconds) {
        const min = Math.floor(seconds / 60);
        const sec = Math.floor(seconds % 60);
        return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    }

    // 生成 SRT 字幕格式
    function generateSRT(segments) {
        return segments.map((seg, i) => {
            const startTime = formatSRTTime(seg.start);
            const endTime = formatSRTTime(seg.end);
            return `${i + 1}\n${startTime} --> ${endTime}\n${seg.text}\n`;
        }).join('\n');
    }

    // SRT 時間格式 (HH:MM:SS,mmm)
    function formatSRTTime(seconds) {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);
        const ms = Math.round((seconds % 1) * 1000);
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
    }

    // 生成 VTT 字幕格式
    function generateVTT(segments) {
        let vtt = 'WEBVTT\n\n';
        vtt += segments.map((seg, i) => {
            const startTime = formatVTTTime(seg.start);
            const endTime = formatVTTTime(seg.end);
            return `${i + 1}\n${startTime} --> ${endTime}\n${seg.text}\n`;
        }).join('\n');
        return vtt;
    }

    // VTT 時間格式 (HH:MM:SS.mmm)
    function formatVTTTime(seconds) {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);
        const ms = Math.round((seconds % 1) * 1000);
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
    }

    // HTML 轉義
    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // 下載檔案工具函數
    function downloadFile(content, filename, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    // 計時器
    function startTimer() {
        let seconds = 0;
        timerDisplay.textContent = '已等待 0 秒';
        timerInterval = setInterval(() => {
            seconds++;
            if (seconds < 60) {
                timerDisplay.textContent = `已等待 ${seconds} 秒`;
            } else {
                const min = Math.floor(seconds / 60);
                const sec = seconds % 60;
                timerDisplay.textContent = `已等待 ${min} 分 ${sec} 秒`;
            }
        }, 1000);
    }

    function stopTimer() {
        if (timerInterval) {
            clearInterval(timerInterval);
            timerInterval = null;
        }
    }

    // === LLM 後處理 ===

    async function processWithLLM(action) {
        if (!currentFullText.trim()) return;

        const apiKey = apiKeyInput.value.trim();

        // 備份當前文字（供復原）
        undoBackup = {
            text: currentFullText,
            segments: JSON.parse(JSON.stringify(currentSegments)),
        };

        // 顯示處理中狀態
        resultArea.classList.add('llm-processing');
        llmBtn.disabled = true;
        const originalBtnText = llmBtn.innerHTML;
        llmBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 處理中...';

        try {
            const response = await fetch('/api/llm-process', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    text: currentFullText,
                    action: action,
                    api_key: apiKey || null,
                }),
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.detail || 'AI 處理失敗');
            }

            const data = await response.json();

            if (action === 'summary') {
                // 摘要用 modal 顯示，不覆蓋原文
                summaryBody.textContent = data.result;
                summaryModal.classList.remove('hidden');
                undoBackup = null; // 摘要不需要復原
            } else {
                // 其他操作替換文字
                currentFullText = data.result;

                if (outputMode === 'timeline' && currentSegments.length > 0) {
                    // 按比例重新分配到各 segment
                    redistributeText(data.result);
                    renderSegments();
                } else {
                    transcriptionText.value = currentFullText;
                }

                showUndoToast();
            }
        } catch (error) {
            alert(`AI 處理失敗: ${error.message}`);
            undoBackup = null;
        } finally {
            resultArea.classList.remove('llm-processing');
            llmBtn.disabled = false;
            llmBtn.innerHTML = originalBtnText;
        }
    }

    // 將 LLM 處理後的文字按比例分配到各 segment
    function redistributeText(newText) {
        if (currentSegments.length === 0) return;

        const totalOrigLen = currentSegments.reduce((sum, s) => sum + s.text.length, 0);
        if (totalOrigLen === 0) {
            currentSegments[0].text = newText;
            return;
        }

        let pos = 0;
        currentSegments.forEach((seg, i) => {
            const ratio = seg.text.length / totalOrigLen;
            const charCount = (i === currentSegments.length - 1)
                ? newText.length - pos
                : Math.round(newText.length * ratio);
            seg.text = newText.slice(pos, pos + charCount);
            pos += charCount;
        });
    }

    function showUndoToast() {
        undoToast.classList.remove('hidden');
        if (undoTimeout) clearTimeout(undoTimeout);
        undoTimeout = setTimeout(() => {
            hideUndoToast();
        }, 10000);
    }

    function hideUndoToast() {
        undoToast.classList.add('hidden');
        if (undoTimeout) {
            clearTimeout(undoTimeout);
            undoTimeout = null;
        }
    }

    // === 歷史紀錄管理 ===

    const HISTORY_KEY = 'transcriber_history';
    const MAX_HISTORY_SIZE = 4.5 * 1024 * 1024; // 4.5MB

    function getHistory() {
        try {
            return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
        } catch {
            return [];
        }
    }

    function saveHistory(history) {
        try {
            localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
        } catch {
            alert('歷史紀錄儲存空間已滿，請刪除舊紀錄。');
        }
    }

    function addToHistory(filename, text, segments, language, mode) {
        const history = getHistory();
        const entry = {
            id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            filename: filename || '未命名',
            date: new Date().toISOString(),
            language: language || '未知',
            text: text,
            segments: segments,
            outputMode: mode,
        };
        history.unshift(entry);

        // 檢查容量
        let json = JSON.stringify(history);
        while (json.length > MAX_HISTORY_SIZE && history.length > 1) {
            history.pop();
            json = JSON.stringify(history);
        }

        saveHistory(history);
    }

    function deleteHistoryItem(id) {
        const history = getHistory().filter(h => h.id !== id);
        saveHistory(history);
        renderHistory();
    }

    function loadHistoryItem(id) {
        const history = getHistory();
        const item = history.find(h => h.id === id);
        if (!item) return;

        currentSegments = item.segments || [];
        currentFullText = item.text || '';
        outputMode = item.outputMode || 'plain';

        // 隱藏歷史面板
        historyPanel.classList.add('hidden');

        // 顯示結果（不播放音訊）
        stopTimer();
        hideAll();
        resultArea.classList.remove('hidden');

        pdfBtn.classList.remove('hidden');
        docBtn.classList.remove('hidden');

        if (outputMode === 'timeline') {
            audioPlayerWrap.classList.add('hidden'); // 歷史紀錄無音訊
            segmentsContainer.classList.remove('hidden');
            plainTextContainer.classList.add('hidden');
            srtBtn.classList.remove('hidden');
            vttBtn.classList.remove('hidden');
            renderSegments();
        } else {
            audioPlayerWrap.classList.add('hidden');
            segmentsContainer.classList.add('hidden');
            plainTextContainer.classList.remove('hidden');
            srtBtn.classList.add('hidden');
            vttBtn.classList.add('hidden');
            renderPlainText();
        }
    }

    function renderHistory() {
        const history = getHistory();
        historyList.innerHTML = '';

        if (history.length === 0) {
            historyList.innerHTML = '<p class="history-empty">尚無歷史紀錄</p>';
            return;
        }

        history.forEach(item => {
            const el = document.createElement('div');
            el.className = 'history-item';

            const preview = (item.text || '').slice(0, 100);
            const date = new Date(item.date);
            const dateStr = `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

            el.innerHTML = `
                <div class="history-item-info">
                    <div class="history-item-name">${escapeHtml(item.filename)}</div>
                    <div class="history-item-date">${dateStr}</div>
                    <div class="history-item-preview">${escapeHtml(preview)}${item.text.length > 100 ? '...' : ''}</div>
                </div>
                <div class="history-item-actions">
                    <button class="history-open-btn" title="開啟"><i class="fa-solid fa-folder-open"></i></button>
                    <button class="history-delete-btn" title="刪除"><i class="fa-solid fa-trash"></i></button>
                </div>
            `;

            el.querySelector('.history-open-btn').addEventListener('click', () => loadHistoryItem(item.id));
            el.querySelector('.history-delete-btn').addEventListener('click', () => deleteHistoryItem(item.id));

            historyList.appendChild(el);
        });
    }

    // === UI 狀態切換 ===

    function hideAll() {
        dropZone.classList.add('hidden');
        fileReadyState.classList.add('hidden');
        loadingState.classList.add('hidden');
        resultArea.classList.add('hidden');
        errorMessage.classList.add('hidden');
    }

    function showUploadArea() {
        stopTimer();
        hideAll();
        dropZone.classList.remove('hidden');
        fileInput.value = '';
        audioPlayer.pause();
        audioPlayer.src = '';
        currentSegments = [];
        currentFullText = '';
        selectedFile = null;
        selectedFiles = [];
        batchResults.forEach(r => { if (r.blobUrl) URL.revokeObjectURL(r.blobUrl); });
        batchResults = [];
        activeBatchIndex = 0;
        batchTabs.classList.add('hidden');
        batchTabs.innerHTML = '';
        batchProgress.classList.add('hidden');
        singleFilePreview.classList.remove('hidden');
        batchFileList.classList.add('hidden');
        loadingText.innerHTML = 'AI 正在仔細聆聽並轉錄中...<br><span class="sub-text">請稍候，這可能需要一點時間</span>';
        if (audioBlobUrl) {
            URL.revokeObjectURL(audioBlobUrl);
            audioBlobUrl = null;
        }
    }

    function showFileReady() {
        hideAll();
        fileReadyState.classList.remove('hidden');
    }

    function showLoading() {
        hideAll();
        loadingState.classList.remove('hidden');
        startTimer();
    }

    function showResult() {
        stopTimer();
        hideAll();
        resultArea.classList.remove('hidden');

        // PDF/DOC 兩種模式都顯示
        pdfBtn.classList.remove('hidden');
        docBtn.classList.remove('hidden');

        if (outputMode === 'timeline') {
            // 時間軸模式：顯示播放器 + 分段列表 + SRT/VTT 按鈕
            audioPlayerWrap.classList.remove('hidden');
            segmentsContainer.classList.remove('hidden');
            plainTextContainer.classList.add('hidden');
            srtBtn.classList.remove('hidden');
            vttBtn.classList.remove('hidden');
            audioPlayer.src = audioBlobUrl;
            renderSegments();
        } else {
            // 純文字模式：顯示 textarea，隱藏播放器與字幕按鈕
            audioPlayerWrap.classList.add('hidden');
            segmentsContainer.classList.add('hidden');
            plainTextContainer.classList.remove('hidden');
            srtBtn.classList.add('hidden');
            vttBtn.classList.add('hidden');
            renderPlainText();
        }
    }

    function showError(msg) {
        stopTimer();
        hideAll();
        errorMessage.classList.remove('hidden');
        errorText.textContent = msg;
    }
});
