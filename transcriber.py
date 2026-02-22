import os
import gc
import logging
import threading
from faster_whisper import WhisperModel

logger = logging.getLogger(__name__)


class Transcriber:
    def __init__(self, model_size="base", device="cpu", compute_type="int8"):
        """
        初始化 Whisper 模型
        """
        self.device = device
        self.compute_type = compute_type
        self.current_model_size = None
        self.model = None
        self._lock = threading.Lock()
        self._load_model_instance(model_size)

    def _load_model_instance(self, model_size):
        if self.current_model_size == model_size:
            return

        logger.info(f"正在載入模型: {model_size} (Device: {self.device}, Compute: {self.compute_type})...")
        try:
            if self.model:
                del self.model
                gc.collect()

            self.model = WhisperModel(model_size, device=self.device, compute_type=self.compute_type)
            self.current_model_size = model_size
            logger.info(f"模型 {model_size} 載入完成。")
        except Exception as e:
            logger.error(f"模型載入失敗: {e}")
            raise

    def transcribe(self, audio_path: str, model_size: str = None, language: str = None, initial_prompt: str = None) -> dict:
        """
        將音訊檔案轉錄為文字，回傳分段資料
        :param audio_path: 音訊檔案路徑
        :param model_size: 指定模型大小 (若與當前不同則會重新載入)
        :param language: 指定語言代碼 (例如 'zh', 'en', 'ja')，None 為自動偵測
        :param initial_prompt: 提示詞，提供專有名詞或領域上下文以提升辨識準確度
        :return: dict 包含 text, segments, language
        """
        if not os.path.exists(audio_path):
            raise FileNotFoundError(f"找不到檔案: {audio_path}")

        with self._lock:
            if model_size and model_size != self.current_model_size:
                logger.info(f"切換模型: {self.current_model_size} -> {model_size}")
                self._load_model_instance(model_size)

            transcribe_kwargs = {
                "beam_size": 5,
                "vad_filter": True,
                "vad_parameters": {"min_silence_duration_ms": 500},
            }
            if language:
                transcribe_kwargs["language"] = language
            if initial_prompt:
                transcribe_kwargs["initial_prompt"] = initial_prompt

            segments, info = self.model.transcribe(audio_path, **transcribe_kwargs)

            logger.info(f"偵測語言: '{info.language}' (信心度: {info.language_probability:.2f})")

            segment_list = []
            full_text = []
            for segment in segments:
                segment_list.append({
                    "start": round(segment.start, 2),
                    "end": round(segment.end, 2),
                    "text": segment.text.strip(),
                })
                full_text.append(segment.text)

        return {
            "text": "".join(full_text),
            "segments": segment_list,
            "language": info.language,
        }
