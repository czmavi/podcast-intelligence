"""Exercise the installed ML libraries with tiny local models and no downloads."""

from importlib.util import find_spec
from pathlib import Path

import numpy as np
import pytest

from app.config import Settings
from app.text_embeddings import TextEmbedder, TextReranker
from app.transcription import Transcriber

pytestmark = pytest.mark.skipif(
    find_spec("transformers") is None, reason="requires the full audio-ml installation"
)


def test_whisper_pipeline_with_timestamps(tmp_path: Path) -> None:
    import torch
    from transformers import (
        GenerationConfig,
        WhisperConfig,
        WhisperFeatureExtractor,
        WhisperForConditionalGeneration,
        WhisperProcessor,
        WhisperTokenizer,
    )

    tokens = [
        *"abcdefghij",
        "<|endoftext|>",
        "<|startoftranscript|>",
        "<|cs|>",
        "<|transcribe|>",
        "<|notimestamps|>",
        "<|0.00|>",
        "<|0.02|>",
        "<|0.04|>",
    ]
    vocab = {token: i for i, token in enumerate(tokens)}
    WhisperProcessor(
        feature_extractor=WhisperFeatureExtractor(),
        tokenizer=WhisperTokenizer(vocab=vocab, merges=[]),
    ).save_pretrained(tmp_path)
    token_ids = {
        "pad_token_id": vocab["<|endoftext|>"],
        "bos_token_id": vocab["<|endoftext|>"],
        "eos_token_id": vocab["<|endoftext|>"],
        "decoder_start_token_id": vocab["<|startoftranscript|>"],
    }
    config = WhisperConfig(
        vocab_size=len(tokens),
        d_model=8,
        encoder_layers=1,
        decoder_layers=1,
        encoder_attention_heads=1,
        decoder_attention_heads=1,
        encoder_ffn_dim=16,
        decoder_ffn_dim=16,
        begin_suppress_tokens=None,
        **token_ids,
    )
    with torch.random.fork_rng(devices=[]):
        torch.manual_seed(0)
        model = WhisperForConditionalGeneration(config)
    model.generation_config = GenerationConfig(
        **token_ids,
        lang_to_id={"<|cs|>": vocab["<|cs|>"]},
        task_to_id={"transcribe": vocab["<|transcribe|>"]},
        no_timestamps_token_id=vocab["<|notimestamps|>"],
        is_multilingual=True,
        max_new_tokens=8,
    )
    model.save_pretrained(tmp_path)

    transcriber = Transcriber(Settings(model_device="cpu", whisper_model=str(tmp_path)))
    pipeline = transcriber.load()
    assert pipeline.model.dtype == torch.float32
    result = transcriber._transcribe_chunk(
        pipeline,
        np.zeros(16000, dtype=np.float32),
        16000,
        {"language": "cs", "task": "transcribe", "num_beams": 5},
        0,
        None,
    )
    assert isinstance(result["text"], str)
    assert isinstance(result["chunks"], list)


def test_embedding_and_reranking(tmp_path: Path) -> None:
    from transformers import (
        BertConfig,
        BertForSequenceClassification,
        BertModel,
        BertTokenizer,
    )

    tokens = ["[PAD]", "[UNK]", "[CLS]", "[SEP]", "[MASK]", "test", "audio"]
    tokenizer = BertTokenizer(vocab={token: i for i, token in enumerate(tokens)})
    config = BertConfig(
        vocab_size=len(tokens),
        hidden_size=8,
        num_hidden_layers=1,
        num_attention_heads=1,
        intermediate_size=16,
        num_labels=1,
    )
    for model, folder in [
        (BertModel(config), "embed"),
        (BertForSequenceClassification(config), "rank"),
    ]:
        model.save_pretrained(tmp_path / folder)
        tokenizer.save_pretrained(tmp_path / folder)

    settings = Settings(
        model_device="cpu",
        text_embedding_model=str(tmp_path / "embed"),
        text_reranker_model=str(tmp_path / "rank"),
    )
    documents = ["test", "audio"]
    vectors = TextEmbedder(settings).embed(documents)
    assert np.shape(vectors) == (2, 8)
    np.testing.assert_allclose(np.linalg.norm(vectors, axis=1), 1.0, atol=1e-6)
    scores = TextReranker(settings).rerank("test", documents)
    assert len(scores) == 2
    assert all(0 <= score <= 1 for score in scores)
