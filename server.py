
import socket
import threading
from datetime import datetime

HOST = "127.0.0.1"
PORT = 5000

clients = []
client_names = []
lock = threading.Lock()


def send_message(client, message):
    client.sendall((message + "\n").encode("utf-8"))


def broadcast(message, sender=None):
    with lock:
        for client in clients[:]:
            if client != sender:
                try:
                    send_message(client, message)
                except OSError:
                    pass


def handle_client(client, address):
    try:
        # Receive username
        username = client.recv(1024).decode("utf-8").strip()

        if not username:
            username = "Guest"

        with lock:
            clients.append(client)
            client_names.append(username)

        print(f"{username} connected from {address}")

        broadcast(f"{username} joined the chat!")

        while True:
            message = client.recv(1024).decode("utf-8").strip()

            if not message:
                break

            if message.lower() == "exit":
                break

            timestamp = datetime.now().strftime("%H:%M")

            chat_message = f"[{timestamp}] {username}: {message}"

            print(chat_message)

            broadcast(chat_message, sender=client)

    except OSError:
        pass

    finally:
        with lock:
            if client in clients:
                index = clients.index(client)
                clients.remove(client)
                name = client_names.pop(index)
            else:
                name = "A user"

        client.close()

        broadcast(f"{name} disconnected.")

        print(f"{name} disconnected")


def start_server():
    server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)

    server.bind((HOST, PORT))
    server.listen()

    print("Chat server started!")
    print(f"Listening on {HOST}:{PORT}")

    while True:
        client, address = server.accept()

        thread = threading.Thread(
            target=handle_client,
            args=(client, address)
        )

        thread.start()


if __name__ == "__main__":
    start_server()
