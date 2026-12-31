// Optional Linux fallback for a worker that exits before "sending". Keep
// the same line protocol and let the parent enforce the same deadlines.
// The script is constant. Only stdin carries the title and body.
export const fallbackScript = String.raw`
import json, os
from gi.repository import Gio, GLib

bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
service = 'org.freedesktop.Notifications'
path = '/org/freedesktop/Notifications'
live = {}
buffer = b''

def report(i, event):
    print(i, event, flush=True)

def signal(bus, sender, path, interface, name, params):
    native = params.unpack()[0]
    if native in live:
        if name == 'NotificationClosed':
            i = live[native]
            report(i, 'close')
            def forget():
                if live.get(native) == i:
                    del live[native]
                return False
            GLib.timeout_add(1500, forget)
        elif name == 'ActionInvoked':
            report(live[native], 'click' if params.unpack()[1] == 'default' else 'action')

def call(method, args, timeout):
    return bus.call_sync(service, path, service, method, args, None,
                         Gio.DBusCallFlags.NONE, timeout, None)

def handle(message):
    i = message['id']
    options = message.get('options')
    if not options:
        for native in list(live):
            if live[native] == i:
                del live[native]
                try:
                    call('CloseNotification', GLib.Variant('(u)', (native,)), 1000)
                except GLib.Error:
                    pass
        return
    try:
        call('GetCapabilities', None, 1000)
    except GLib.Error:
        return report(i, 'refused')
    args = GLib.Variant('(susssasa{sv}i)', ('Tempo Flow', 0, '', options['title'],
        GLib.markup_escape_text(options.get('body', '')), ['default', 'Open', '0', options['actions'][0]['text']], {}, -1))
    report(i, 'sending')
    try:
        native, = call('Notify', args, 40000).unpack()
    except GLib.Error:
        return report(i, 'failed')
    live[native] = i
    report(i, 'show')

def read(fd, condition):
    global buffer
    chunk = os.read(fd, 65536)
    if not chunk:
        loop.quit()
        return False
    buffer += chunk
    while b'\n' in buffer:
        line, buffer = buffer.split(b'\n', 1)
        handle(json.loads(line))
    return True

bus.signal_subscribe(service, service, None, path, None, Gio.DBusSignalFlags.NONE, signal)
loop = GLib.MainLoop()
GLib.io_add_watch(0, GLib.IO_IN | GLib.IO_HUP, read)
loop.run()
`;
