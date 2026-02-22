import gc
import logging
import os
import threading

logger = logging.getLogger(__name__)


class QwenTranscriber:
    """Qwen3-ASR 語音辨識引擎"""

    MODELS = {
        "qwen-0.6b": "Qwen/Qwen3-ASR-0.6B",
        "qwen-1.7b": "Qwen/Qwen3-ASR-1.7B",
    }

    # Qwen3-ASR 使用完整語言名稱
    LANGUAGE_MAP = {
        "zh": "Chinese",
        "en": "English",
        "ja": "Japanese",
        "ko": "Korean",
        "fr": "French",
        "de": "German",
        "es": "Spanish",
    }

    def __init__(self):
        self.model = None
        self.current_model_id = None
        self._lock = threading.Lock()

    def _load_model(self, model_key):
        """載入 Qwen3-ASR 模型"""
        model_id = self.MODELS.get(model_key)
        if not model_id:
            raise ValueError(f"不支援的 Qwen 模型: {model_key}")

        if self.current_model_id == model_id:
            return

        logger.info(f"正在載入 Qwen3-ASR 模型: {model_id}...")

        try:
            import torch
            from qwen_asr import Qwen3ASRModel

            if self.model:
                del self.model
                gc.collect()
                if torch.cuda.is_available():
                    torch.cuda.empty_cache()

            # 偵測最佳裝置
            if torch.cuda.is_available():
                device_map = "cuda:0"
                dtype = torch.bfloat16
                logger.info("使用 CUDA GPU 加速")
            elif hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
                device_map = "mps"
                dtype = torch.float16
                logger.info("使用 Apple MPS 加速")
            else:
                device_map = "cpu"
                dtype = torch.float32
                logger.info("使用 CPU（速度較慢）")

            self.model = Qwen3ASRModel.from_pretrained(
                model_id,
                dtype=dtype,
                device_map=device_map,
                max_inference_batch_size=32,
                max_new_tokens=4096,
            )

            self.current_model_id = model_id
            logger.info(f"Qwen3-ASR 模型 {model_id} 載入完成。")

        except ImportError:
            raise ImportError(
                "未安裝 qwen-asr 套件。請執行：pip install qwen-asr\n"
                "若需要 GPU 加速，請確保已安裝支援 CUDA 的 PyTorch。"
            )
        except Exception as e:
            logger.error(f"Qwen3-ASR 模型載入失敗: {e}")
            raise

    def transcribe(self, audio_path: str, model_size: str = "qwen-0.6b",
                   language: str = None, initial_prompt: str = None) -> dict:
        """
        使用 Qwen3-ASR 轉錄音訊檔案
        :param audio_path: 音訊檔案路徑
        :param model_size: 模型大小 ('qwen-0.6b' 或 'qwen-1.7b')
        :param language: 語言代碼 ('zh', 'en' 等)，None 為自動偵測
        :param initial_prompt: 提示詞（Qwen3-ASR 目前不支援，保留參數一致性）
        :return: dict 包含 text, segments, language
        """
        if not os.path.exists(audio_path):
            raise FileNotFoundError(f"找不到檔案: {audio_path}")

        with self._lock:
            self._load_model(model_size)

            # 轉換語言代碼為 Qwen 格式
            qwen_lang = self.LANGUAGE_MAP.get(language) if language else None

            logger.info(f"Qwen3-ASR 開始轉錄 (語言: {qwen_lang or '自動偵測'})")

            results = self.model.transcribe(
                audio=audio_path,
                language=qwen_lang,
            )

            result = results[0]
            detected_lang = result.language or "unknown"

            # 將 Qwen 的完整語言名稱對應回短代碼
            lang_code = language or self._reverse_language(detected_lang)

            # 建立 segment 資料
            # Qwen3-ASR 的 time_stamps 是字元/詞級別，需要聚合成句子級 segment
            segments = self._build_segments(result)

            full_text = result.text.strip() if result.text else ""

            logger.info(f"Qwen3-ASR 轉錄完成 (語言: {detected_lang}, 文字長度: {len(full_text)})")

        return {
            "text": full_text,
            "segments": segments,
            "language": lang_code,
        }

    def _reverse_language(self, lang_name: str) -> str:
        """將語言全名轉為短代碼"""
        reverse_map = {v.lower(): k for k, v in self.LANGUAGE_MAP.items()}
        return reverse_map.get(lang_name.lower(), lang_name[:2].lower())

    def _build_segments(self, result) -> list:
        """
        從 Qwen3-ASR 結果建立分段資料。
        如果有 time_stamps 則按標點/停頓聚合為句子級別，
        否則將整段文字作為單一 segment。
        """
        text = result.text.strip() if result.text else ""
        if not text:
            return []

        # 若有 time_stamps，嘗試聚合
        if hasattr(result, "time_stamps") and result.time_stamps:
            stamps = result.time_stamps
            if isinstance(stamps, list) and len(stamps) > 0:
                # time_stamps 可能是巢狀結構
                flat_stamps = stamps[0] if isinstance(stamps[0], list) else stamps
                return self._aggregate_timestamps(flat_stamps)

        # 無時間戳時，按標點分段
        return self._split_by_punctuation(text)

    def _aggregate_timestamps(self, stamps) -> list:
        """將字元/詞級別的時間戳聚合為句子級 segment"""
        segments = []
        current_text = ""
        current_start = None

        # 句子結束標點
        sentence_endings = {"。", "！", "？", ".", "!", "?", "；", ";", "\n"}

        for stamp in stamps:
            char_text = stamp.text if hasattr(stamp, "text") else str(stamp)
            start_ms = stamp.start_time if hasattr(stamp, "start_time") else 0
            end_ms = stamp.end_time if hasattr(stamp, "end_time") else 0

            # Qwen3-ASR 時間戳為毫秒，轉為秒
            start_sec = start_ms / 1000.0
            end_sec = end_ms / 1000.0

            if current_start is None:
                current_start = start_sec

            current_text += char_text

            if char_text.strip() in sentence_endings and len(current_text.strip()) > 0:
                segments.append({
                    "start": round(current_start, 2),
                    "end": round(end_sec, 2),
                    "text": current_text.strip(),
                })
                current_text = ""
                current_start = None

        # 剩餘文字
        if current_text.strip():
            segments.append({
                "start": round(current_start or 0, 2),
                "end": round(end_sec if stamps else 0, 2),
                "text": current_text.strip(),
            })

        return segments

    def _split_by_punctuation(self, text: str) -> list:
        """無時間戳時，按標點將文字分為多個 segment（時間設為 0）"""
        import re
        # 按句子結尾標點分割
        sentences = re.split(r'(?<=[。！？.!?；;])', text)
        segments = []
        for s in sentences:
            s = s.strip()
            if s:
                segments.append({
                    "start": 0,
                    "end": 0,
                    "text": s,
                })
        if not segments and text.strip():
            segments.append({"start": 0, "end": 0, "text": text.strip()})
        return segments
