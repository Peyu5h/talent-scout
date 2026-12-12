import os

from dotenv import load_dotenv
from langchain_groq import ChatGroq

load_dotenv()

llm = ChatGroq(model=os.getenv("GROQ_MODEL", "openai/gpt-oss-120b"), temperature=0, reasoning_effort="low")


def structured(schema):
    return llm.with_structured_output(schema, method="json_schema", strict=True)
