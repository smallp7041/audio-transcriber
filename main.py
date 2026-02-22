import logging
import os
import uuid

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from transcriber import Transcriber
from qwen_transcriber import QwenTranscriber

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger(__name__)

app = FastAPI()

# 設定 CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 建立暫存目錄
UPLOAD_DIR = "temp_uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

# 檔案限制
MAX_FILE_SIZE = 500 * 1024 * 1024  # 500MB
ALLOWED_EXTENSIONS = {".mp3", ".wav", ".m4a", ".ogg", ".flac", ".wma", ".aac", ".webm"}
ALLOWED_ENGINES = {"whisper", "qwen"}
WHISPER_MODELS = {"base", "small", "medium", "large-v3"}
QWEN_MODELS = {"qwen-0.6b", "qwen-1.7b"}
ALLOWED_LANGUAGES = {None, "zh", "en", "ja", "ko", "fr", "de", "es"}

# 初始化轉錄器（延遲載入，首次使用時才載入模型）
whisper_transcriber = None
qwen_transcriber = None


@app.post("/upload")
async def upload_audio(
    file: UploadFile = File(...),
    engine: str = Form("whisper"),
    model_size: str = Form("base"),
    language: str = Form(None),
    prompt: str = Form(None),
):
    """
    接收音訊檔案並回傳轉錄文字
    """
    global whisper_transcriber, qwen_transcriber

    # 驗證引擎
    if engine not in ALLOWED_ENGINES:
        raise HTTPException(status_code=400, detail=f"不支援的引擎: {engine}")

    # 驗證模型大小
    if engine == "whisper" and model_size not in WHISPER_MODELS:
        raise HTTPException(status_code=400, detail=f"不支援的 Whisper 模型: {model_size}")
    if engine == "qwen" and model_size not in QWEN_MODELS:
        raise HTTPException(status_code=400, detail=f"不支援的 Qwen 模型: {model_size}")

    # 驗證語言參數
    if language and language not in ALLOWED_LANGUAGES:
        raise HTTPException(status_code=400, detail=f"不支援的語言: {language}")

    # 驗證副檔名
    file_extension = os.path.splitext(file.filename)[1].lower()
    if file_extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"不支援的檔案格式: {file_extension}")

    # 讀取檔案並檢查大小
    content = await file.read()
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="檔案過大，上限為 500MB")

    # 儲存上傳的檔案
    unique_filename = f"{uuid.uuid4()}{file_extension}"
    file_path = os.path.join(UPLOAD_DIR, unique_filename)

    try:
        with open(file_path, "wb") as buffer:
            buffer.write(content)

        logger.info(f"開始轉錄: {file.filename} (引擎: {engine}, 模型: {model_size}, 語言: {language or '自動偵測'})")

        # 根據引擎選擇轉錄器
        if engine == "qwen":
            if qwen_transcriber is None:
                qwen_transcriber = QwenTranscriber()
            result = qwen_transcriber.transcribe(
                file_path,
                model_size=model_size,
                language=language or None,
                initial_prompt=prompt or None,
            )
        else:
            if whisper_transcriber is None:
                whisper_transcriber = Transcriber(model_size=model_size)
            result = whisper_transcriber.transcribe(
                file_path,
                model_size=model_size,
                language=language or None,
                initial_prompt=prompt or None,
            )

        logger.info(f"轉錄完成: {file.filename} ({len(result['segments'])} 段)")
        return JSONResponse(content={
            "text": result["text"],
            "segments": result["segments"],
            "language": result["language"],
            "filename": file.filename,
        })

    except ImportError as e:
        logger.error(f"缺少依賴套件: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    except FileNotFoundError as e:
        logger.error(f"檔案未找到: {e}")
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        logger.error(f"轉錄失敗: {e}")
        raise HTTPException(status_code=500, detail=f"轉錄失敗: {str(e)}")
    finally:
        # 清理暫存檔案
        if os.path.exists(file_path):
            os.remove(file_path)


# === LLM 後處理 ===

ALLOWED_ACTIONS = {"polish", "fix_typos", "punctuation", "remove_filler", "summary"}

ACTION_PROMPTS = {
    "polish": "請全面潤飾以下逐字稿文字。修正錯字、補充標點符號、移除口語贅詞（如「嗯」、「那個」、「就是」），使文字流暢易讀，但不要改變原意。直接輸出潤飾後的文字，不要加任何說明。",
    "fix_typos": "請修正以下逐字稿中的錯字和用詞錯誤，保持原有格式和語氣不變。直接輸出修正後的文字，不要加任何說明。",
    "punctuation": "請為以下逐字稿文字加上適當的標點符號（逗號、句號、問號、驚嘆號等），使文字更易閱讀。不要修改任何文字內容。直接輸出加標點後的文字，不要加任何說明。",
    "remove_filler": "請移除以下逐字稿中的口語贅詞和填充詞（如「嗯」、「啊」、「那個」、「就是說」、「然後」等不必要的口語詞），保持原意不變。直接輸出處理後的文字，不要加任何說明。",
    "summary": "請為以下逐字稿文字生成一份簡潔的摘要，包含主要討論的重點和結論。使用條列式呈現。",
}


class LLMProcessRequest(BaseModel):
    text: str
    action: str
    api_key: str | None = None


@app.post("/api/llm-process")
async def llm_process(req: LLMProcessRequest):
    """
    使用 Claude API 對逐字稿進行後處理
    """
    if req.action not in ALLOWED_ACTIONS:
        raise HTTPException(status_code=400, detail=f"不支援的操作: {req.action}")

    if not req.text.strip():
        raise HTTPException(status_code=400, detail="文字不可為空")

    # API key: 環境變數優先，其次用使用者傳入的
    api_key = os.environ.get("ANTHROPIC_API_KEY") or req.api_key
    if not api_key:
        raise HTTPException(status_code=400, detail="請設定 ANTHROPIC_API_KEY 環境變數或輸入 API Key")

    try:
        import anthropic

        client = anthropic.Anthropic(api_key=api_key)
        system_prompt = ACTION_PROMPTS[req.action]

        message = client.messages.create(
            model="claude-sonnet-4-5-20250929",
            max_tokens=4096,
            system=system_prompt,
            messages=[{"role": "user", "content": req.text}],
        )

        result_text = message.content[0].text
        logger.info(f"LLM 後處理完成 (action: {req.action}, input: {len(req.text)} chars, output: {len(result_text)} chars)")

        return JSONResponse(content={
            "result": result_text,
            "action": req.action,
        })

    except ImportError:
        raise HTTPException(status_code=500, detail="未安裝 anthropic 套件，請執行: pip install anthropic")
    except Exception as e:
        logger.error(f"LLM 處理失敗: {e}")
        raise HTTPException(status_code=500, detail=f"AI 處理失敗: {str(e)}")


# 掛載靜態檔案 (前端)
app.mount("/", StaticFiles(directory="static", html=True), name="static")

if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8001, reload=True)
