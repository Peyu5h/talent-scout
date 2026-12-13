import os
from functools import cache

from dotenv import load_dotenv
from langchain_groq import ChatGroq
from langchain_openai import ChatOpenAI

load_dotenv()


@cache  # built on first use, so importing needs no keys
def chain():
    models = []
    if os.getenv("GROQ_API_KEY"):
        models.append(ChatGroq(
            model=os.getenv("GROQ_MODEL", "openai/gpt-oss-120b"),
            temperature=0,
            reasoning_effort="low",
            max_retries=2,  # a busy groq should hand over to the fallback quickly
        ))
    if os.getenv("CLOUDFLARE_AI_API_TOKEN"):
        models.append(ChatOpenAI(
            model=os.getenv("CLOUDFLARE_MODEL", "@cf/openai/gpt-oss-120b"),
            base_url=f"https://api.cloudflare.com/client/v4/accounts/{os.environ['CLOUDFLARE_ACCOUNT_ID']}/ai/v1",
            api_key=os.environ["CLOUDFLARE_AI_API_TOKEN"],
            temperature=0,
            reasoning_effort="low",
            max_tokens=4096,  # cloudflare cuts off at 256 otherwise
            max_retries=2,
        ))
    if not models:
        raise RuntimeError("set GROQ_API_KEY or CLOUDFLARE_AI_API_TOKEN in .env")
    return models



# first model that answers wins, a bad key, rate limit or broken output moves to the next
def fallback(runnables):
    first, *rest = runnables
    return first.with_fallbacks(rest) if rest else first


def structured(schema, lead=0):
    # lead rotates which provider goes first so parallel batches spread across both
    models = chain()
    order = models[lead % len(models):] + models[:lead % len(models)]
    return fallback([m.with_structured_output(schema, method="json_schema", strict=True) for m in order])


def with_tools(tools):
    return fallback([m.bind_tools(tools) for m in chain()])
