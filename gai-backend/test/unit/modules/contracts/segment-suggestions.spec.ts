import { segmentSuggestions } from '../../../../src/modules/contracts/contract-options';

describe('segmentSuggestions', () => {
  it('junta grafias que só diferem em acento, caixa ou espaço', () => {
    expect(
      segmentSuggestions(['SAUDE', 'Saúde', 'saúde ', 'Saúde', 'Governo']),
    ).toEqual(['Governo', 'Saúde']);
  });

  it('no empate prefere a grafia acentuada', () => {
    expect(segmentSuggestions(['SAUDE', 'SAÚDE'])).toEqual(['SAÚDE']);
  });

  it('ignora vazios e normaliza espaços internos', () => {
    expect(
      segmentSuggestions([null, undefined, '', '   ', 'Conselho  regional']),
    ).toEqual(['Conselho regional']);
  });
});
