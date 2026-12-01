from app import safe_csv_cell
from test_phase2 import app


def test_local_api_rejects_untrusted_hosts_and_cross_site_changes(app):
    client = app.test_client()
    assert client.get('/api/sessions', headers={'Host':'external.invalid'}).status_code == 400
    assert client.delete('/api/sessions', headers={'Sec-Fetch-Site':'cross-site'}).status_code == 403
    response = client.get('/api/export/sessions.csv')
    assert response.headers['Cache-Control'] == 'no-store'
    assert response.headers['X-Content-Type-Options'] == 'nosniff'


def test_csv_obscured_formula_and_numeric_value():
    for value in ('\ufeff=1+1','\u200b\t@SUM(A1)','\u0000-4'):
        assert safe_csv_cell(value) == "'" + value
    assert safe_csv_cell(-4) == -4
