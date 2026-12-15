"""Exercise selection and recovery without running the GPU."""
import os
import runpy
from unittest.mock import patch

os.environ["MAGENTA_BRIDGE_TOKEN"]="test"
engine=runpy.run_path("scripts/magenta-backing-server.py")
lyrics="下雨一起回家\n书包还是干的\n你的袖口湿了\n我把画藏进衣里\n\n妈妈别再淋雨\n今天换我为你撑伞"

def check(candidates,expected):
    attempts=[]
    def render(root,spec,lines,language):
        assert language=="zh" and lines[-1]=="今天换我为你撑伞"
        attempts.append(spec.copy())
        weak=candidates[len(attempts)-1]
        if isinstance(weak,Exception):
            raise weak
        return len(attempts),weak
    with patch.dict(engine["sing"].__globals__,{"render_take":render}):
        engine["sing"]("test","warm",lyrics,0)
    assert engine["GIFTS"]["test"][1][0]==expected
    assert len(attempts)==len(candidates)
    if len(attempts)==3:
        assert attempts[-1]["lyrics"].endswith("今天换我为你撑伞\n今天换我为你撑伞")

check([[]],1)
check([[6],[3]],2)
check([[2,4,6],[1,2,3,6],[3]],3)
check([[2,4,6],[1,2,3,6],TimeoutError()],1)
check([[2,4,6],[]],2)
print("OK - first take, dedication tie, targeted recovery, failed retry and early stop")
