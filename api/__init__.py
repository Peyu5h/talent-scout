import os

# only types named in the state schema get restored from checkpoints
os.environ.setdefault("LANGGRAPH_STRICT_MSGPACK", "true")
