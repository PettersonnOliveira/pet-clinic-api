package com.portfolio.Pet.Clinic.API.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class AuthRequest {

    @NotBlank(message = "Usuário é obrigatório")
    @Size(max = 100)
    private String username;

    @NotBlank(message = "Senha é obrigatória")
    @Size(max = 100)
    private String password;

    public String getUsername() {
        return username;
    }
    public void setUsername(String username) {
        this.username = username;
    }
    public String getPassword() {
        return password;
    }
    public void setPassword(String password) {
        this.password = password;
    }
}
