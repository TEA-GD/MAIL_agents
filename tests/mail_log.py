"""Run from repo root with pgserver installed in the test venv."""
import os
import tempfile
from pathlib import Path
import pgserver
from ingestion.mail_log import app

with tempfile.TemporaryDirectory() as tmp:
    server = pgserver.get_server(Path(tmp))
    os.environ.update(ENDY_KEYLESS="0", LOG_DATABASE_URL=server.get_uri(), ENDY_DOMAINS="corp.test,second.test",
                      ENDY_WRITE_KEY="w"*32, ENDY_READ_KEY="r"*32)
    app.setup()
    app.setup()
    client = app.app.test_client()
    view = ("endy", "r"*32)
    headers = {"Authorization":"Bearer " + "w"*32}
    data = dict(id="00000000-0000-4000-a000-000000000001", sender="a@CORP.test",
                recipients="b@corp.test", files=[])

    def send():
        return client.post("/api/mail", headers=headers, json=data).status_code

    def read(query=""):
        response = client.get("/log"+query, auth=view)
        assert response.status_code == 200
        return response.text

    assert client.get("/log").status_code == 401
    assert client.get("/log", auth=("endy","w"*32)).status_code == 401
    assert client.post("/api/mail", json=data).status_code == 401
    assert send() == 204 and "No matching" in read()
    data["sender"] = "a@evilcorp.test"
    assert send() == send() == 204
    assert read("?view=external").count(data["sender"]) == 1
    assert "No matching" in read("?view=files")
    data.update(id=data["id"][:-1]+"2", sender="a@second.test",
                files=[dict(name="<test>.pdf", mime="application/pdf", bytes=0),
                       dict(name="abc.txt", mime="text/plain", bytes=-1)])
    assert send() == 400
    data["files"][1]["bytes"] = 1234
    assert send() == 204
    html = read("?view=files")
    assert all(x in html for x in ["&lt;test&gt;.pdf", "abc.txt", "application/pdf", "1,234", "Internal"])
    assert "abc.txt" not in read("?view=external")
    os.environ["ENDY_KEYLESS"] = "1"
    del os.environ["ENDY_WRITE_KEY"]
    app.setup()
    data.update(id=data["id"][:-1]+"3", sender="test@outside.test")
    assert client.post("/api/mail", json=data).status_code == 204
    assert client.get("/log").status_code == 401
    assert data["sender"] in read("?view=external")
    server.cleanup()
    print("Mail Log PostgreSQL checks passed")
