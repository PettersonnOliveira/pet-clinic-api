-- V2: vincula tutores (owners) ao usuario criador para isolamento de dados
ALTER TABLE owners ADD COLUMN user_id BIGINT;

ALTER TABLE owners
    ADD CONSTRAINT fk_owners_user FOREIGN KEY (user_id) REFERENCES users (id);

CREATE INDEX idx_owners_user_id ON owners (user_id);
