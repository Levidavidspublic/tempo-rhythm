"""Exercise local message decoding with ordinary text only."""
from email.message import EmailMessage

from mail import message_text

for encoding in ("quoted-printable", "base64"):
    message = EmailMessage()
    message.set_content("Café 雪", cte=encoding)
    assert message_text(message.as_bytes()).strip() == "Café 雪"
    message.add_alternative("<b>Alternative</b>", subtype="html")
    assert message_text(message.as_bytes()).strip() == "Café 雪"
    html = EmailMessage()
    html.set_content('<span style="color: navy">Hello</span>', subtype="html", cte=encoding)
    assert message_text(html.as_bytes()).strip() == "Hello"
