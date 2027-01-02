# Conda may shadow the system Python that owns Ubuntu's python3-gi.
python=python3
if ! python3 -c 'import gi' 2>/dev/null && [ -x /usr/bin/python3 ]; then
    python=/usr/bin/python3
fi
